import {
  CURRENT_SCHEMA_VERSION,
  FlowSchema,
  type AnalyticsEvent,
  type Flow,
} from '@kopees/core';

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

export interface FlowClientConfig {
  /** Defaults to https://api.kopees.com */
  baseUrl?: string;
  userId: string;
  timeoutMs?: number;
  storage?: StorageAdapter;
}

interface CachedEntry {
  etag?: string;
  flow: Flow;
  cachedAt: number;
}

export interface LoadFlowResult {
  flow: Flow;
  source: 'network' | 'cache' | 'fallback';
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

  constructor(config: FlowClientConfig) {
    this.baseUrl = (config.baseUrl ?? DEFAULT_API_URL).replace(/\/+$/, '');
    this.userId = config.userId;
    this.timeoutMs = config.timeoutMs ?? 700;
    this.storage = config.storage ?? new MemoryStorage();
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

  async loadFlow(placement: string, fallback: Flow): Promise<LoadFlowResult> {
    const cached = await this.readCache(placement);
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), this.timeoutMs);

    try {
      const url = `${this.baseUrl}/v1/flows/${encodeURIComponent(placement)}?userId=${encodeURIComponent(this.userId)}&schemaVersion=${CURRENT_SCHEMA_VERSION}`;
      const headers: Record<string, string> = {};
      if (cached?.etag) {
        headers['If-None-Match'] = cached.etag;
      }

      const res = await fetch(url, { headers, signal: controller.signal });
      clearTimeout(timer);

      if (res.status === 304 && cached) {
        return { flow: cached.flow, source: 'cache' };
      }

      if (res.ok) {
        const json = (await res.json()) as { flow?: unknown };
        const validated = FlowSchema.safeParse(json.flow);
        if (validated.success) {
          const etag = res.headers.get('ETag') ?? undefined;
          await this.writeCache(placement, {
            etag,
            flow: validated.data,
            cachedAt: Date.now(),
          });
          return { flow: validated.data, source: 'network' };
        }
      }
    } catch {
      clearTimeout(timer);
    }

    if (cached) {
      return { flow: cached.flow, source: 'cache' };
    }
    return { flow: fallback, source: 'fallback' };
  }

  track(event: Omit<AnalyticsEvent, 'userId' | 'timestamp'>): void {
    this.eventQueue.push({
      ...event,
      userId: this.userId,
      timestamp: Date.now(),
    });
    if (this.eventQueue.length >= 5 || event.event === 'flow_completed') {
      void this.flush();
    }
  }

  async flush(): Promise<void> {
    if (this.eventQueue.length === 0) return;
    const batch = this.eventQueue.splice(0, 50);
    try {
      await fetch(`${this.baseUrl}/v1/events`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ events: batch }),
      });
    } catch {
      // Drop silently on offline failure so UX is never interrupted
    }
  }
}

/** @deprecated Renamed to {@link KopeesClient}. Kept so existing imports keep working. */
export const OnboardKitClient = KopeesClient;
/** @deprecated Renamed to {@link KopeesClient}. */
export type OnboardKitClient = KopeesClient;
