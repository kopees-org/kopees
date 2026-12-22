import type { Flow } from '@kopees/core';

/** People who first reached a step on a day, from `GET /v1/studio/analytics/:placement/daily`. */
export interface DailyRow {
  day: string;
  variantId: string;
  event: 'flow_started' | 'screen_viewed' | 'flow_completed';
  screenId: string;
  platform: 'ios' | 'android' | 'other';
  users: number;
}

export const CHARTS = {
  starts: { label: 'Flow starts', about: 'People who started a flow for the first time.' },
  completed: { label: 'Completed flows', about: 'People who finished a flow for the first time.' },
  rate: { label: 'Completion rate', about: 'People who finished, out of the people who started in the same days.' },
  funnel: { label: 'Screen funnel', about: 'How many people reached each screen of a flow.' },
} as const;
export type ChartId = keyof typeof CHARTS;
export type Metric = Exclude<ChartId, 'funnel'>;

export const PLATFORMS = { all: 'Everyone', ios: 'iOS', android: 'Android' } as const;
export type PlatformFilter = keyof typeof PLATFORMS;

/** Whole weeks, so every point of a weekly chart covers seven days. */
export const RANGES = { 7: '7 days', 28: '4 weeks', 91: '13 weeks', 364: '52 weeks' } as const;
export type Range = keyof typeof RANGES;
export type Breakdown = 'none' | 'flow' | 'platform';

export interface Bucket {
  from: string;
  to: string;
}
export interface Series {
  id: string;
  label: string;
  /** A color slot, 1 to 4, or 0 for the grey "everything else". It belongs to the flow or platform, not its rank. */
  slot: number;
  values: Array<number | null>;
  total: number | null;
}

const DAY = 86_400_000;
export const addDays = (day: string, n: number): string => new Date(Date.parse(day) + n * DAY).toISOString().slice(0, 10);
export const toChart = (v: string | null): ChartId => (v !== null && Object.hasOwn(CHARTS, v) ? (v as ChartId) : 'starts');

/** One point per day up to four weeks, then one per week. The last ends today (UTC). */
export function bucketsFor(range: Range, today: string): Bucket[] {
  const size = range > 28 ? 7 : 1;
  return Array.from({ length: range / size }, (_, i) => {
    const from = addDays(today, 1 - range + i * size);
    return { from, to: addDays(from, size - 1) };
  });
}

const sum = (rows: DailyRow[], event: DailyRow['event']) => rows.reduce((n, r) => (r.event === event ? n + r.users : n), 0);

/** The metric over some rows. A rate is null when nobody started. */
export function measure(rows: DailyRow[], metric: Metric): number | null {
  const starts = sum(rows, 'flow_started');
  if (metric === 'starts') return starts;
  const completed = sum(rows, 'flow_completed');
  if (metric === 'completed') return completed;
  return starts > 0 ? Math.min(100, Math.round((completed / starts) * 1000) / 10) : null;
}

const within = (rows: DailyRow[], { from, to }: Bucket) => rows.filter((r) => r.day >= from && r.day <= to);
export const onPlatform = (rows: DailyRow[], platform: PlatformFilter) => (platform === 'all' ? rows : rows.filter((r) => r.platform === platform));

const MAX_SERIES = 4;

/** The lines of a chart. With more than four flows, the ones with the most starts get a line and the rest share one. */
export function toSeries(
  rows: DailyRow[],
  metric: Metric,
  breakdown: Breakdown,
  buckets: Bucket[],
  flows: Array<{ id: string; name: string }>,
): Series[] {
  const shown = within(rows, { from: buckets[0]!.from, to: buckets.at(-1)!.to });
  const line = (id: string, label: string, slot: number, own: DailyRow[]): Series => ({
    id,
    label,
    slot,
    values: buckets.map((b) => measure(within(own, b), metric)),
    total: measure(own, metric),
  });
  if (breakdown === 'none') return [line('all', CHARTS[metric].label, 1, shown)];
  if (breakdown === 'platform') {
    const of = (p: DailyRow['platform']) => shown.filter((r) => r.platform === p);
    return [
      line('ios', 'iOS', 1, of('ios')),
      line('android', 'Android', 2, of('android')),
      ...(of('other').length > 0 ? [line('other', 'Unknown', 0, of('other'))] : []),
    ];
  }
  const startsOf = (id: string) => sum(shown.filter((r) => r.variantId === id), 'flow_started');
  const active = flows.filter((f) => shown.some((r) => r.variantId === f.id));
  const top = active.length <= MAX_SERIES ? active : [...active].sort((a, b) => startsOf(b.id) - startsOf(a.id)).slice(0, MAX_SERIES);
  // In published order, so a color stays with its flow when the filters change.
  const kept = active.filter((f) => top.includes(f));
  const rest = shown.filter((r) => !kept.some((f) => f.id === r.variantId));
  return [
    ...kept.map((f, i) => line(f.id, f.name, i + 1, shown.filter((r) => r.variantId === f.id))),
    ...(rest.length > 0 ? [line('rest', 'Other flows', 0, rest)] : []),
  ];
}

/** "+12%", "+3.1 points" or null when there's nothing earlier to compare with. */
export function changeLabel(now: number | null, before: number | null, metric: Metric): string | null {
  if (now === null || before === null || (metric !== 'rate' && before === 0)) return null;
  const diff = metric === 'rate' ? Math.round((now - before) * 10) / 10 : Math.round(((now - before) / before) * 100);
  if (diff === 0) return 'Same as before';
  const sign = diff > 0 ? '+' : '−';
  return metric === 'rate' ? `${sign}${Math.abs(diff)} points` : `${sign}${Math.abs(diff)}%`;
}

export interface FunnelScreen {
  screenId: string;
  views: number;
  conversionFromStart: number;
}

export function toFunnel(rows: DailyRow[], flow: Flow): { starts: number; completed: number; steps: FunnelScreen[] } {
  const own = rows.filter((r) => r.variantId === flow.variantId);
  const starts = sum(own, 'flow_started');
  return {
    starts,
    completed: sum(own, 'flow_completed'),
    steps: flow.screens.map(({ id: screenId }) => {
      const views = sum(own.filter((r) => r.screenId === screenId), 'screen_viewed');
      return { screenId, views, conversionFromStart: starts > 0 ? Math.min(100, Math.round((views / starts) * 100)) : 0 };
    }),
  };
}

/** The top of the axis and its three or four gridlines, on round numbers. */
export function axisTicks(max: number, percent: boolean): number[] {
  if (percent) return [0, 25, 50, 75, 100];
  const target = Math.max(1, max) / 4;
  const power = 10 ** Math.floor(Math.log10(target));
  const step = Math.max(1, [1, 2, 5, 10].map((n) => n * power).find((s) => s >= target)!);
  return Array.from({ length: Math.ceil(Math.max(1, max) / step) + 1 }, (_, i) => i * step);
}
