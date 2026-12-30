/** Mirrors SdkInstallReport in apps/api/src/sdkHealth.ts (GET /v1/studio/sdk-status). */
export interface SdkCheck {
  id: 'connected' | 'flow' | 'analytics' | 'sdk_version';
  label: string;
  state: 'pass' | 'warn' | 'fail' | 'pending';
  detail: string;
}

export interface SdkInstallReport {
  installKey: string;
  placement: string;
  sdk: string;
  platform: string;
  osVersion: string | null;
  appVersion: string | null;
  keyPrefix: string | null;
  firstSeenAt: string;
  lastSeenAt: string;
  lastEventAt: string | null;
  lastStatus: number | null;
  flowVersion: number | null;
  activity: 'live' | 'recent' | 'stale';
  health: 'healthy' | 'warning' | 'error';
  checks: SdkCheck[];
}

/** Same window as the API: seen in the last 2 minutes counts as live. */
const LIVE_WINDOW_MS = 2 * 60_000;

export function isInstallLive(install: Pick<SdkInstallReport, 'lastSeenAt'>, now = Date.now()): boolean {
  return now - Date.parse(install.lastSeenAt) <= LIVE_WINDOW_MS;
}

/** Newest first, one entry per install. Used to merge `sdk_heartbeat` SSE events. */
export function mergeInstall(list: SdkInstallReport[], next: SdkInstallReport): SdkInstallReport[] {
  return [next, ...list.filter((i) => i.installKey !== next.installKey)].sort((a, b) =>
    b.lastSeenAt.localeCompare(a.lastSeenAt),
  );
}

export function timeAgo(iso: string, now: number): string {
  const s = Math.max(0, Math.round((now - Date.parse(iso)) / 1000));
  if (s < 5) return 'just now';
  if (s < 60) return `${s}s ago`;
  const m = Math.round(s / 60);
  if (m < 60) return `${m} min ago`;
  const h = Math.round(m / 60);
  if (h < 48) return `${h} h ago`;
  return `${Math.round(h / 24)} days ago`;
}

export const PLATFORM_LABEL: Record<string, string> = { ios: 'iOS', android: 'Android', web: 'Web' };
