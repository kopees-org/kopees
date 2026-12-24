/**
 * Live SDK health: lets Studio show, in real time, whether an app has the Kopees SDK
 * installed and working ("is my app connected?").
 *
 * Every SDK flow fetch and analytics batch leaves a heartbeat. Heartbeats are folded into
 * one row per (placement, SDK version, platform, app version) and pushed to Studio over the
 * workspace SSE stream. No personal data: no user ids, device ids or IP addresses.
 *
 * Runs on Node and in the Cloudflare Worker (no Node imports).
 */

export interface SdkHeartbeat {
  placement: string;
  /** e.g. `react-native/0.4.0`, or `react-native/<0.4` for SDKs that predate the header. */
  sdk: string;
  /** `ios`, `android`, `web` or `unknown`. */
  platform: string;
  osVersion: string | null;
  appVersion: string | null;
  /** Lookup prefix of the publishable key used, if any. */
  keyPrefix: string | null;
  kind: 'flow_fetch' | 'events';
  /** HTTP status the SDK got (flow fetches only). */
  status: number | null;
  flowVersion: number | null;
  variantId: string | null;
}

export interface SdkInstall {
  installKey: string;
  placement: string;
  sdk: string;
  platform: string;
  osVersion: string | null;
  appVersion: string | null;
  keyPrefix: string | null;
  firstSeenAt: string;
  lastSeenAt: string;
  lastFetchAt: string | null;
  lastEventAt: string | null;
  lastStatus: number | null;
  flowVersion: number | null;
  variantId: string | null;
}

export type SdkCheckState = 'pass' | 'warn' | 'fail' | 'pending';

export interface SdkCheck {
  id: 'connected' | 'flow' | 'analytics' | 'sdk_version';
  label: string;
  state: SdkCheckState;
  detail: string;
}

export interface SdkInstallReport extends SdkInstall {
  /** `live`: seen in the last 2 minutes. `recent`: in the last 24 hours. `stale`: older. */
  activity: 'live' | 'recent' | 'stale';
  health: 'healthy' | 'warning' | 'error';
  checks: SdkCheck[];
}

export const LIVE_WINDOW_MS = 2 * 60_000;
const RECENT_WINDOW_MS = 24 * 60 * 60_000;
/** Installs not seen for this long are dropped from the list. */
export const INSTALL_RETENTION_MS = 30 * 24 * 60 * 60_000;
/** Label for SDKs released before X-Kopees-SDK existed (0.3 and earlier). */
export const LEGACY_SDK_LABEL = 'react-native/<0.4';

export const SDK_HEADERS = {
  sdk: 'X-Kopees-SDK',
  platform: 'X-Kopees-Platform',
  appVersion: 'X-Kopees-App-Version',
} as const;

/** Keeps header values short and printable before they are stored or shown in Studio. */
function clean(value: string | null | undefined, max = 48): string | null {
  if (!value) return null;
  const trimmed = value.replace(/[^\w .@/+:<>-]/g, '').trim().slice(0, max);
  return trimmed || null;
}

function platformFromUserAgent(ua: string): string {
  if (/okhttp|android/i.test(ua)) return 'android';
  if (/CFNetwork|Darwin|iPhone|iPad/i.test(ua)) return 'ios';
  if (/Mozilla/i.test(ua)) return 'web';
  return 'unknown';
}

/** The app's platform (`ios`, `android`, …), from the SDK's header or, for older SDKs, the user agent. */
export function platformOf(header: (name: string) => string | undefined | null): string {
  const [name] = (clean(header(SDK_HEADERS.platform)) ?? '').split(' ');
  return clean(name?.toLowerCase(), 16) ?? platformFromUserAgent(header('User-Agent') ?? '');
}

/** The app's own version, such as `2.3.1`, when it's passed to the SDK. */
export function appVersionOf(header: (name: string) => string | undefined | null): string | null {
  return clean(header(SDK_HEADERS.appVersion), 32);
}

export interface HeartbeatSource {
  header(name: string): string | undefined | null;
  /** Query parameter reader (flow fetches). */
  query?(name: string): string | undefined | null;
}

/**
 * Identifies an SDK request. Returns null for anything that isn't the SDK (Studio, curl,
 * browsers), so only real app traffic shows up as an install.
 *
 * SDK 0.4+ sends X-Kopees-SDK. Earlier SDKs are recognised by the `schemaVersion` query
 * parameter on flow fetches, or a React Native networking user agent on event batches.
 */
export function identifySdkClient(
  source: HeartbeatSource,
  kind: SdkHeartbeat['kind'],
): Pick<SdkHeartbeat, 'sdk' | 'platform' | 'osVersion' | 'appVersion'> | null {
  const ua = source.header('User-Agent') ?? '';
  const sdkHeader = clean(source.header(SDK_HEADERS.sdk));
  let sdk = sdkHeader;
  if (!sdk) {
    const legacyFetch = kind === 'flow_fetch' && source.query?.('schemaVersion') != null;
    const legacyEvents = kind === 'events' && /okhttp|CFNetwork/i.test(ua);
    if (!legacyFetch && !legacyEvents) return null;
    sdk = LEGACY_SDK_LABEL;
  }

  const platformHeader = clean(source.header(SDK_HEADERS.platform));
  const [, ...osParts] = (platformHeader ?? '').split(' ');
  return {
    sdk,
    platform: platformOf((name) => source.header(name)),
    osVersion: clean(osParts.join(' '), 24),
    appVersion: appVersionOf((name) => source.header(name)),
  };
}

export function installKeyOf(h: Pick<SdkHeartbeat, 'placement' | 'sdk' | 'platform' | 'appVersion'>): string {
  return [h.placement, h.sdk, h.platform, h.appVersion ?? ''].join('|').slice(0, 200);
}

function ago(ms: number): string {
  const s = Math.max(0, Math.round(ms / 1000));
  if (s < 60) return `${s}s ago`;
  const m = Math.round(s / 60);
  if (m < 60) return `${m} min ago`;
  const h = Math.round(m / 60);
  if (h < 48) return `${h} h ago`;
  return `${Math.round(h / 24)} days ago`;
}

/** Turns a stored install into the checklist Studio shows. Pure, so Studio and tests agree. */
export function assessSdkInstall(install: SdkInstall, now = Date.now()): SdkInstallReport {
  const sinceSeen = now - Date.parse(install.lastSeenAt);
  const activity: SdkInstallReport['activity'] =
    sinceSeen <= LIVE_WINDOW_MS ? 'live' : sinceSeen <= RECENT_WINDOW_MS ? 'recent' : 'stale';

  const checks: SdkCheck[] = [
    {
      id: 'connected',
      label: 'SDK reached Kopees',
      state: activity === 'stale' ? 'warn' : 'pass',
      detail: `Last request ${ago(sinceSeen)}.`,
    },
  ];

  const status = install.lastStatus;
  if (status === 200 || status === 304) {
    checks.push({
      id: 'flow',
      label: 'Flow delivered',
      state: 'pass',
      detail: `${install.placement} v${install.flowVersion ?? '?'}${install.variantId ? ` (variant ${install.variantId})` : ''}${status === 304 ? ', served from the app cache (304)' : ''}.`,
    });
  } else if (status === 404) {
    checks.push({
      id: 'flow',
      label: 'Flow delivered',
      state: 'fail',
      detail: `Placement "${install.placement}" isn't published in this workspace, so the app shows its bundled fallback. Publish it, or fix the placement name in the app.`,
    });
  } else if (status === 426) {
    checks.push({
      id: 'flow',
      label: 'Flow delivered',
      state: 'fail',
      detail: 'The published flow needs a newer SDK, so the app shows its bundled fallback. Update the Kopees SDK in your app.',
    });
  } else if (status === null) {
    checks.push({
      id: 'flow',
      label: 'Flow delivered',
      state: 'pending',
      detail: 'No flow request seen yet, only analytics.',
    });
  } else {
    checks.push({
      id: 'flow',
      label: 'Flow delivered',
      state: 'fail',
      detail: `The last flow request failed with HTTP ${status}; the app uses its cached or bundled flow.`,
    });
  }

  checks.push(
    install.lastEventAt
      ? {
          id: 'analytics',
          label: 'Analytics arriving',
          state: 'pass',
          detail: `Last batch ${ago(now - Date.parse(install.lastEventAt))}.`,
        }
      : {
          id: 'analytics',
          label: 'Analytics arriving',
          state: 'pending',
          detail: 'Waiting for the first batch. The SDK sends events after 5 interactions or when the flow completes.',
        },
  );

  checks.push(
    install.sdk !== LEGACY_SDK_LABEL
      ? { id: 'sdk_version', label: 'SDK version', state: 'pass', detail: install.sdk }
      : {
          id: 'sdk_version',
          label: 'SDK version',
          state: 'warn',
          detail: 'An SDK older than 0.4. It works, but update @kopees/react-native for publishable keys and full diagnostics.',
        },
  );

  const health: SdkInstallReport['health'] = checks.some((c) => c.state === 'fail')
    ? 'error'
    : checks.some((c) => c.state === 'warn')
      ? 'warning'
      : 'healthy';
  return { ...install, activity, health, checks };
}

/** Applies a heartbeat to an install row (or creates it). Shared by both repositories. */
export function applyHeartbeat(existing: SdkInstall | undefined, h: SdkHeartbeat, at: string): SdkInstall {
  const base: SdkInstall = existing ?? {
    installKey: installKeyOf(h),
    placement: h.placement,
    sdk: h.sdk,
    platform: h.platform,
    osVersion: null,
    appVersion: h.appVersion,
    keyPrefix: null,
    firstSeenAt: at,
    lastSeenAt: at,
    lastFetchAt: null,
    lastEventAt: null,
    lastStatus: null,
    flowVersion: null,
    variantId: null,
  };
  const next: SdkInstall = {
    ...base,
    lastSeenAt: at,
    osVersion: h.osVersion ?? base.osVersion,
    keyPrefix: h.keyPrefix ?? base.keyPrefix,
  };
  if (h.kind === 'flow_fetch') {
    next.lastFetchAt = at;
    next.lastStatus = h.status;
    if (h.flowVersion !== null) next.flowVersion = h.flowVersion;
    if (h.variantId !== null) next.variantId = h.variantId;
  } else {
    next.lastEventAt = at;
  }
  return next;
}

/** Where heartbeats are stored: implemented by each FlowRepository. */
export interface SdkInstallStore {
  recordSdkHeartbeat(heartbeat: SdkHeartbeat, at: string): Promise<SdkInstall>;
  listSdkInstalls(): Promise<SdkInstall[]>;
}

/** A heartbeat changed nothing worth showing within this window: skip the write. */
const WRITE_THROTTLE_MS = 10_000;
const MAX_TRACKED = 2_000;

/**
 * Records heartbeats for one workspace and broadcasts changes to Studio.
 * Writes are throttled per install so a busy app costs at most one write every 10s,
 * but anything Studio would show differently (new install, status or version change,
 * first analytics) is written and broadcast immediately.
 */
export class SdkHealthMonitor {
  private lastWrite = new Map<string, { at: number; signature: string }>();

  constructor(
    private readonly store: SdkInstallStore,
    private readonly broadcast: (report: SdkInstallReport) => void,
  ) {}

  async record(heartbeat: SdkHeartbeat, now = Date.now()): Promise<void> {
    const key = `${installKeyOf(heartbeat)}|${heartbeat.kind}`;
    const signature = `${heartbeat.status}|${heartbeat.flowVersion}|${heartbeat.variantId}|${heartbeat.keyPrefix}`;
    const previous = this.lastWrite.get(key);
    if (previous && previous.signature === signature && now - previous.at < WRITE_THROTTLE_MS) return;

    if (this.lastWrite.size >= MAX_TRACKED) this.lastWrite.clear();
    this.lastWrite.set(key, { at: now, signature });
    const install = await this.store.recordSdkHeartbeat(heartbeat, new Date(now).toISOString());
    this.broadcast(assessSdkInstall(install, now));
  }

  async list(now = Date.now()): Promise<SdkInstallReport[]> {
    const installs = await this.store.listSdkInstalls();
    return installs
      .filter((i) => now - Date.parse(i.lastSeenAt) <= INSTALL_RETENTION_MS)
      .sort((a, b) => b.lastSeenAt.localeCompare(a.lastSeenAt))
      .map((i) => assessSdkInstall(i, now));
  }
}
