import {
  CURRENT_SCHEMA_VERSION,
  FlowSchema,
  type AnalyticsEvent,
  type Flow,
} from '@kopees/core';
import { SDK_VERSION } from './version.js';

export { SDK_VERSION };

export interface StorageAdapter {
  getItem(key: string): Promise<string | null> | string | null;
  setItem(key: string, value: string): Promise<void> | void;
}

class MemoryStorage implements StorageAdapter {
  private map = new Map<string, string>();
  getItem(key: string) {
    return this.map.get(key) ?? null;
  }
  setItem(key: string, value: string) {
    this.map.set(key, value);
  }
}

/** Hosted Kopees Edge API. Override `baseUrl` / `apiUrl` for local development. */
export const DEFAULT_API_URL = 'https://api.kopees.com';
/** How long a person waits for the newest flow at most. */
export const DEFAULT_TIMEOUT_MS = 700;

export interface FlowClientConfig {
  /** Defaults to https://api.kopees.com */
  baseUrl?: string;
  userId: string;
  timeoutMs?: number;
  storage?: StorageAdapter;
  /**
   * Publishable key (`kp_pub_…`) from Studio → Connect app. Routes requests to your
   * workspace. Safe to ship in the app: it can only read flows and send analytics.
   * Omit it for a self-hosted server with a single workspace.
   */
  publishableKey?: string;
  /** Your app's version, shown in Studio's live SDK status. */
  appVersion?: string;
  /** OS name and version, e.g. `ios 18.2`. `<OnboardingFlow>` fills this in. */
  platform?: string;
  /** Log every request and decision to the console, prefixed with [Kopees]. */
  debug?: boolean;
}

export interface LoadFlowDiagnostics {
  /** HTTP status, or null when the request failed or timed out. */
  status: number | null;
  latencyMs: number;
  /** Why the network flow wasn't used, when it wasn't. */
  problem?: string;
}

/** Result of {@link KopeesClient.verify} / {@link verifyKopeesSetup}. */
export interface KopeesSetupReport {
  ok: boolean;
  apiUrl: string;
  placement: string;
  status: number | null;
  latencyMs: number;
  flowVersion?: number;
  variantId?: string;
  sdkVersion: string;
  message: string;
}

const LOG_PREFIX = '[Kopees]';
const MAX_UNSENT_EVENTS = 200;

/** React Native defines __DEV__; setup problems are surfaced as console warnings there. */
function isDevBuild(): boolean {
  try {
    return (globalThis as { __DEV__?: unknown }).__DEV__ === true;
  } catch {
    return false;
  }
}

interface CachedEntry {
  etag?: string;
  flow: Flow;
  /** From the flow response. Undefined when the server is older than campaigns. */
  campaignId?: string | null;
  cachedAt: number;
}

export interface LoadFlowResult {
  flow: Flow;
  source: 'network' | 'cache' | 'fallback';
  diagnostics?: LoadFlowDiagnostics;
}

/**
 * Resilient OTA client with ETag caching, strict timeout, Zod validation,
 * and guaranteed offline fallback so onboarding never blocks or crashes.
 */
export class KopeesClient {
  private baseUrl: string;
  private userId: string;
  private timeoutMs: number;
  private storage: StorageAdapter;
  private eventQueue: AnalyticsEvent[] = [];
  private headers: Record<string, string>;
  private debug: boolean;
  /** Which campaign each placement's flow came from, so events can say it. */
  private campaigns = new Map<string, { variantId: string; campaignId: string | null }>();
  /** Loads in progress, so asking twice at once sends one request. */
  private loading = new Map<string, Promise<LoadFlowResult | { flow: null; diagnostics: LoadFlowDiagnostics }>>();

  constructor(config: FlowClientConfig) {
    this.baseUrl = (config.baseUrl ?? DEFAULT_API_URL).replace(/\/+$/, '');
    this.userId = config.userId;
    this.timeoutMs = config.timeoutMs ?? DEFAULT_TIMEOUT_MS;
    this.storage = config.storage ?? new MemoryStorage();
    this.debug = config.debug ?? false;
    // Identifies the SDK so Studio's live "Connect app" check can show this install.
    // No personal data: SDK version, OS and app version only.
    this.headers = { 'X-Kopees-SDK': `react-native/${SDK_VERSION}` };
    if (config.platform) this.headers['X-Kopees-Platform'] = config.platform;
    if (config.appVersion) this.headers['X-Kopees-App-Version'] = config.appVersion;
    if (config.publishableKey) this.headers['X-API-Key'] = config.publishableKey;
  }

  private log(message: string): void {
    if (!this.debug) return;
    try {
      console.log(`${LOG_PREFIX} ${message}`);
    } catch {
      // Logging must never affect the host app.
    }
  }

  /** Setup problems: shown in development builds, or always with `debug`. */
  private warn(message: string): void {
    if (!this.debug && !isDevBuild()) return;
    try {
      console.warn(`${LOG_PREFIX} ${message}`);
    } catch {
      // Logging must never affect the host app.
    }
  }

  private flowUrl(placement: string): string {
    return `${this.baseUrl}/v1/flows/${encodeURIComponent(placement)}?userId=${encodeURIComponent(this.userId)}&schemaVersion=${CURRENT_SCHEMA_VERSION}`;
  }

  /** Explains a non-OK flow response in one sentence. */
  private describeStatus(status: number, placement: string): string {
    switch (status) {
      case 401:
        return 'The publishable key was rejected (401). Copy it again from Studio → Connect app.';
      case 403:
        return 'This key may not read flows (403). Use a publishable key (kp_pub_…).';
      case 404:
        return `Placement "${placement}" isn't published at ${this.baseUrl}. Publish it in Studio, or check the placement name.`;
      case 426:
        return 'The published flow needs a newer SDK (426). Update @kopees/react-native.';
      default:
        return `The flow request failed with HTTP ${status}.`;
    }
  }

  private cacheKey(placement: string) {
    return `@kopees:flow:${placement}`;
  }

  private async readCache(placement: string): Promise<CachedEntry | null> {
    try {
      const raw = await this.storage.getItem(this.cacheKey(placement));
      if (!raw) return null;
      const parsed = JSON.parse(raw) as CachedEntry;
      const valid = FlowSchema.safeParse(parsed.flow);
      if (!valid.success) return null;
      return { ...parsed, flow: valid.data };
    } catch {
      return null;
    }
  }

  private async writeCache(placement: string, entry: CachedEntry): Promise<void> {
    try {
      await this.storage.setItem(this.cacheKey(placement), JSON.stringify(entry));
    } catch {
      // Never crash on storage quota/permission errors
    }
  }

  /** Resolves within `timeoutMs`, whatever the network and the storage do. Never rejects. */
  async loadFlow(placement: string, fallback: Flow): Promise<LoadFlowResult> {
    let load = this.loading.get(placement);
    if (!load) {
      load = this.fetchOrCache(placement).finally(() => this.loading.delete(placement));
      this.loading.set(placement, load);
    }
    const result = await load;
    if (result.flow) return result;
    this.warn(`${result.diagnostics.problem} Showing the bundled fallback flow.`);
    // No campaign chose the bundled flow.
    this.rememberCampaign(placement, fallback, null);
    return { flow: fallback, source: 'fallback', diagnostics: result.diagnostics };
  }

  private async fetchOrCache(placement: string): Promise<LoadFlowResult | { flow: null; diagnostics: LoadFlowDiagnostics }> {
    const controller = new AbortController();
    let timer: ReturnType<typeof setTimeout> | undefined;
    // Raced as well, because some fetch implementations ignore the abort signal.
    const timedOut = new Promise<never>((_, reject) => {
      timer = setTimeout(() => {
        controller.abort();
        reject(new Error('Timed out'));
      }, this.timeoutMs);
    });
    timedOut.catch(() => {});
    const startedAt = Date.now();
    // Slow storage gets half the time. The request then goes out without it, and a copy that
    // arrives later can still replace a failed request.
    let stored: CachedEntry | null = null;
    const reading = this.readCache(placement).then((entry) => void (stored = entry));
    let waiting: ReturnType<typeof setTimeout> | undefined;
    await Promise.race([reading, new Promise<void>((done) => (waiting = setTimeout(done, this.timeoutMs / 2)))]);
    clearTimeout(waiting);
    const cached = stored as CachedEntry | null;
    let status: number | null = null;
    let problem: string | undefined;

    try {
      const headers: Record<string, string> = { ...this.headers };
      if (cached?.etag) {
        headers['If-None-Match'] = cached.etag;
      }

      const ask = () => Promise.race([fetch(this.flowUrl(placement), { headers, signal: controller.signal }), timedOut]);
      const read = async (from: Response) => {
        const json = (await Promise.race([from.json().catch(() => null), timedOut])) as { flow?: unknown; campaignId?: unknown } | null;
        if (controller.signal.aborted) throw new Error('Timed out');
        return { campaignId: json?.campaignId, validated: FlowSchema.safeParse(json?.flow) };
      };
      let res = await ask();
      status = res.status;
      const latencyMs = Date.now() - startedAt;

      if (res.status === 304 && cached) {
        clearTimeout(timer);
        this.rememberCampaign(placement, cached.flow, cached.campaignId);
        this.log(`"${placement}" is up to date (304, ${latencyMs} ms): showing cached v${cached.flow.version}.`);
        return { flow: cached.flow, source: 'cache', diagnostics: { status, latencyMs } };
      }

      if (res.ok) {
        let body = await read(res);
        if (!body.validated.success) {
          // The phone's own HTTP cache can keep a broken response and serve it for as long as the
          // server says "not changed". An ETag that never matches always gets the whole flow.
          headers['If-None-Match'] = '"none"';
          const again = await ask();
          if (again.ok) {
            res = again;
            body = await read(res);
          }
        }
        const { validated } = body;
        if (validated.success) {
          clearTimeout(timer);
          const campaignId = typeof body.campaignId === 'string' || body.campaignId === null ? body.campaignId : undefined;
          this.rememberCampaign(placement, validated.data, campaignId);
          const etag = res.headers.get('ETag') ?? undefined;
          // Not awaited: the person shouldn't wait for the phone to save it.
          void this.writeCache(placement, {
            etag,
            flow: validated.data,
            campaignId,
            cachedAt: Date.now(),
          });
          this.log(
            `Loaded "${placement}" v${validated.data.version} (variant ${validated.data.variantId}) from ${this.baseUrl} in ${latencyMs} ms.`,
          );
          return { flow: validated.data, source: 'network', diagnostics: { status, latencyMs } };
        }
        problem = 'The server sent a flow that failed validation.';
      } else {
        problem = this.describeStatus(res.status, placement);
      }
    } catch (err) {
      problem = controller.signal.aborted
        ? `No response from ${this.baseUrl} within ${this.timeoutMs} ms. On a phone, apiUrl must be reachable from the device (not localhost).`
        : `Couldn't reach ${this.baseUrl}: ${String((err as Error)?.message ?? err)}`;
    }
    // The request failed early: use the time that's left to get the saved copy.
    await Promise.race([reading, timedOut]).catch(() => {});
    clearTimeout(timer);

    const diagnostics: LoadFlowDiagnostics = { status, latencyMs: Date.now() - startedAt, problem };
    const saved = stored as CachedEntry | null;
    if (!saved) return { flow: null, diagnostics };
    this.warn(`${problem} Showing the cached flow.`);
    this.rememberCampaign(placement, saved.flow, saved.campaignId);
    return { flow: saved.flow, source: 'cache', diagnostics };
  }

  /**
   * Checks the setup end to end: reaches the API, fetches the placement with your key, and
   * prints a one-line report. The request also lights up Studio → Connect app. Never throws.
   */
  async verify(placement: string): Promise<KopeesSetupReport> {
    const startedAt = Date.now();
    const report = (fields: Omit<KopeesSetupReport, 'apiUrl' | 'placement' | 'latencyMs' | 'sdkVersion'>) => {
      const full: KopeesSetupReport = {
        apiUrl: this.baseUrl,
        placement,
        latencyMs: Date.now() - startedAt,
        sdkVersion: SDK_VERSION,
        ...fields,
      };
      try {
        (full.ok ? console.log : console.warn)(`${LOG_PREFIX} ${full.ok ? '✓' : '✗'} ${full.message}`);
      } catch {
        // Logging must never affect the host app.
      }
      return full;
    };

    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), Math.max(this.timeoutMs, 5_000));
    try {
      const res = await fetch(this.flowUrl(placement), { headers: this.headers, signal: controller.signal });
      clearTimeout(timer);
      if (!res.ok) {
        return report({ ok: false, status: res.status, message: this.describeStatus(res.status, placement) });
      }
      const json = (await res.json()) as { flow?: unknown };
      const validated = FlowSchema.safeParse(json.flow);
      if (!validated.success) {
        return report({ ok: false, status: res.status, message: 'The server sent a flow that failed validation.' });
      }
      const { version, variantId } = validated.data;
      return report({
        ok: true,
        status: res.status,
        flowVersion: version,
        variantId,
        message: `Kopees is set up: "${placement}" v${version} (variant ${variantId}) from ${this.baseUrl} in ${Date.now() - startedAt} ms.`,
      });
    } catch (err) {
      clearTimeout(timer);
      return report({
        ok: false,
        status: null,
        message: controller.signal.aborted
          ? `No response from ${this.baseUrl} within 5 s. Check apiUrl and the device's network.`
          : `Couldn't reach ${this.baseUrl}: ${String((err as Error)?.message ?? err)}`,
      });
    }
  }

  private rememberCampaign(placement: string, { variantId }: Flow, campaignId: string | null | undefined): void {
    if (campaignId === undefined) this.campaigns.delete(placement);
    else this.campaigns.set(placement, { variantId, campaignId });
  }

  track(event: Omit<AnalyticsEvent, 'userId' | 'timestamp'>): void {
    const from = this.campaigns.get(event.placement);
    this.eventQueue.push({
      ...(from && from.variantId === event.variantId ? { campaignId: from.campaignId } : {}),
      ...event,
      userId: this.userId,
      timestamp: Date.now(),
    });
    // A start goes out at once: people who leave early may close the app before anything else is sent.
    if (this.eventQueue.length >= 5 || event.event === 'flow_started' || event.event === 'flow_completed') {
      void this.flush();
    }
  }

  async flush(): Promise<void> {
    if (this.eventQueue.length === 0) return;
    const batch = this.eventQueue.splice(0, 50);
    try {
      const res = await fetch(`${this.baseUrl}/v1/events`, {
        method: 'POST',
        headers: { ...this.headers, 'Content-Type': 'application/json' },
        body: JSON.stringify({ events: batch }),
      });
      if (res.status === 429 || res.status >= 500) throw new Error(`HTTP ${res.status}`);
      if (res.ok) this.log(`Sent ${batch.length} analytics event(s).`);
      else this.warn(`Analytics were rejected with HTTP ${res.status}.`);
      // A full batch can leave events behind that nothing else would send.
      if (batch.length === 50) void this.flush();
    } catch {
      // Offline, or the server has a problem: keep the newest ones in memory, and send them with the next events.
      this.eventQueue = [...batch, ...this.eventQueue].slice(-MAX_UNSENT_EVENTS);
      this.log(`Couldn't send ${batch.length} analytics event(s); trying again later.`);
    }
  }
}

export interface VerifySetupOptions extends Omit<FlowClientConfig, 'userId'> {
  placement: string;
  /** Same as `<OnboardingFlow apiUrl>`. Defaults to https://api.kopees.com */
  apiUrl?: string;
  /** Defaults to `kopees-verify`. Only affects which A/B variant the check sees. */
  userId?: string;
}

/**
 * One-off setup check, e.g. from a debug screen or app start in development:
 *
 * ```ts
 * verifyKopeesSetup({ apiUrl: 'https://api.kopees.com', placement: 'main_onboarding', publishableKey: 'kp_pub_…' });
 * // [Kopees] ✓ Kopees is set up: "main_onboarding" v6 (variant control) from https://api.kopees.com in 142 ms.
 * ```
 */
export function verifyKopeesSetup({ placement, userId, apiUrl, ...config }: VerifySetupOptions): Promise<KopeesSetupReport> {
  return new KopeesClient({ ...config, baseUrl: apiUrl ?? config.baseUrl, userId: userId ?? 'kopees-verify' }).verify(placement);
}

/** @deprecated Renamed to {@link KopeesClient}. Kept so existing imports keep working. */
export const OnboardKitClient = KopeesClient;
/** @deprecated Renamed to {@link KopeesClient}. */
export type OnboardKitClient = KopeesClient;
