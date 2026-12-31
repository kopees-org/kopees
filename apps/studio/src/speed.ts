/**
 * Measures how fast Studio and kopees.com are in real browsers, and sends one report when the page
 * is first left or hidden. Only in builds with VITE_SPEED_REPORTS=1 (see main.tsx, and speed.ts in
 * apps/site).
 *
 * A report has times, the page and the kind of device. No ids, cookies, workspace or names.
 * Browsers that can't measure something leave it out.
 */
const PAGES = ['overview', 'home', 'tests', 'studio', 'analytics', 'templates', 'integrations', 'connect', 'mcp', 'keys', 'settings'];

/** The page in the address, if it's one of ours. Nothing else from the address is sent. */
export function pageOf(search: string): string {
  const page = new URLSearchParams(search).get('page') ?? '';
  return PAGES.includes(page) ? page : 'start';
}

/** Cumulative Layout Shift: the worst burst of jumps (less than 1 s apart, 5 s in all). */
export function layoutShift(shifts: Array<{ startTime: number; value: number }>): number {
  let worst = 0;
  let sum = 0;
  let first = 0;
  let last = -Infinity;
  for (const { startTime, value } of shifts) {
    if (startTime - last >= 1000 || startTime - first >= 5000) {
      sum = 0;
      first = startTime;
    }
    last = startTime;
    sum += value;
    worst = Math.max(worst, sum);
  }
  return worst;
}

/** Interaction to Next Paint: the slowest interaction, leaving out one for every 50. */
export function slowestInteraction(durations: Iterable<number>, interactions: number): number | undefined {
  const slowest = [...durations].sort((a, b) => b - a);
  return slowest[Math.min(slowest.length - 1, Math.floor(interactions / 50))];
}

/** `page` is a word the API knows (apps/api/src/studioSpeed.ts), `api` where the API is ('' for the same origin). */
export function startSpeedReport(page: string, api: string): void {
  // Opened in the background: the times would say nothing about waiting.
  if (document.visibilityState === 'hidden' || typeof PerformanceObserver === 'undefined') return;
  const shifts: Array<{ startTime: number; value: number }> = [];
  const interactions = new Map<number, number>();
  let lcp: number | undefined;
  const flush: Array<() => void> = [];
  const observe = <T extends PerformanceEntry>(type: string, onEntry: (entry: T) => void, options = {}): boolean => {
    if (!PerformanceObserver.supportedEntryTypes.includes(type)) return false;
    const read = (entries: PerformanceEntryList) => (entries as T[]).forEach(onEntry);
    const observer = new PerformanceObserver((list) => read(list.getEntries()));
    observer.observe({ type, buffered: true, ...options });
    flush.push(() => read(observer.takeRecords()));
    return true;
  };

  observe('largest-contentful-paint', (entry) => {
    lcp = entry.startTime;
  });
  const countsShifts = observe<PerformanceEntry & { value: number; hadRecentInput: boolean }>('layout-shift', (entry) => {
    if (!entry.hadRecentInput) shifts.push(entry);
  });
  observe<PerformanceEntry & { interactionId?: number }>(
    'event',
    ({ interactionId, duration }) => {
      if (interactionId) interactions.set(interactionId, Math.max(duration, interactions.get(interactionId) ?? 0));
    },
    { durationThreshold: 40 },
  );

  const send = () => {
    if (document.visibilityState !== 'hidden') return;
    document.removeEventListener('visibilitychange', send);
    for (const read of flush) read();
    const [navigation] = performance.getEntriesByType('navigation') as PerformanceNavigationTiming[];
    const count = (performance as { interactionCount?: number }).interactionCount ?? interactions.size;
    const ms = (value: number | undefined) => (value === undefined ? undefined : Math.round(value));
    const report = {
      page,
      device: window.innerWidth < 768 ? 'phone' : 'computer',
      ttfb: ms(navigation?.responseStart),
      lcp: ms(lcp),
      inp: ms(slowestInteraction(interactions.values(), count)),
      cls: countsShifts ? Math.round(layoutShift(shifts) * 1000) / 1000 : undefined,
    };
    // `omit`: without the sign-in cookie, so the server can't tell whose it is.
    fetch(`${api}/v1/studio-speed`, { method: 'POST', body: JSON.stringify(report), mode: 'no-cors', credentials: 'omit', keepalive: true }).catch(() => {});
  };
  document.addEventListener('visibilitychange', send);
}
