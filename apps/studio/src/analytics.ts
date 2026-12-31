import type { Flow } from '@kopees/core';

/** People who first reached a step on a day, from `GET /v1/studio/analytics/:placement/daily`. */
export interface DailyRow {
  day: string;
  /** Set on the Analytics page, which adds up every campaign. The API leaves it out. */
  placement?: string;
  /** Empty for bundled flows that were never published. */
  variantId: string;
  event: 'flow_started' | 'screen_viewed' | 'flow_completed' | 'notifications_allowed' | 'notifications_denied' | 'completed_in' | 'loaded_in' | 'skipped' | 'went_back' | 'opened_latest' | 'opened_saved' | 'opened_bundled' | 'answered' | 'chose';
  /** For `skipped` and `went_back`, the screen people left. For `answered`, a quiz's answer key, and for `chose`, that and the option (`goal:sleep`). For `completed_in`, a range of seconds such as `30-45`, or `1800-`, and for `loaded_in`, of milliseconds. */
  screenId: string;
  platform: 'ios' | 'android' | 'other';
  /** The version of the app people had. Missing when the app didn't send it. */
  appVersion?: string;
  /** The version of the flow people had. Missing for counts from before this was kept, 0 when it isn't known. */
  flowVersion?: number;
  users: number;
}

/** A published version, from `GET /v1/studio/analytics/:placement/versions`. */
export interface FlowVersion {
  variantId: string;
  version: number;
  day: string;
}

/** What changed on a placement that day, from the same request. */
export interface ChangeRow {
  day: string;
  kind: 'published' | 'split' | 'audiences';
  variantId?: string;
  version?: number;
}

export const CHARTS = {
  starts: { label: 'Flow starts', about: 'People who started a flow for the first time.' },
  completed: { label: 'Completed flows', about: 'People who finished a flow for the first time.' },
  rate: { label: 'Completion rate', about: 'People who finished, out of the people who started in the same days.' },
  time: { label: 'Time to complete', about: 'How long a flow typically takes, from its first screen to the end. Half of the people were faster.' },
  notifications: { label: 'Notifications allowed', about: 'People who allowed notifications, out of the people who were asked and answered.' },
  load: { label: 'Loading time', about: 'How long people typically wait for a flow’s first screen. Half of them waited less.' },
  fallback: { label: 'Fallback rate', about: 'People who saw a saved or bundled flow because the latest one didn’t arrive in time, out of everyone who opened a flow.' },
} as const;
export type ChartId = keyof typeof CHARTS;
export type Metric = ChartId;

export const PLATFORMS = { all: 'Everyone', ios: 'iOS', android: 'Android' } as const;
export type PlatformFilter = keyof typeof PLATFORMS;

export type Unit = 'people' | 'percent' | 'seconds' | 'ms';
export const unitOf = (metric: ChartId): Unit =>
  metric === 'time' ? 'seconds' : metric === 'load' ? 'ms' : metric === 'rate' || metric === 'notifications' || metric === 'fallback' ? 'percent' : 'people';

/** Whole weeks, so every point of a weekly chart covers seven days. */
export const RANGES = { 7: '7 days', 28: '4 weeks', 91: '13 weeks', 364: '52 weeks' } as const;
export type Range = keyof typeof RANGES;
/** "4 weeks", or "12 days" for a period that isn't one of the ranges. */
export const periodLabel = (days: number): string => (Object.hasOwn(RANGES, days) ? RANGES[days as Range] : days === 1 ? 'day' : `${days} days`);
export type Breakdown = 'none' | 'campaign' | 'flow' | 'platform' | 'version';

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

/** One point per day up to four weeks, then one per week. The last ends today (UTC), and the first is shorter when the days aren't whole weeks. */
export function bucketsFor(days: number, today: string): Bucket[] {
  const size = days > 28 ? 7 : 1;
  const start = addDays(today, 1 - days);
  const count = Math.ceil(days / size);
  return Array.from({ length: count }, (_, i) => {
    const from = addDays(today, 1 - (count - i) * size);
    return { from: from < start ? start : from, to: addDays(from, size - 1) };
  });
}

export const sum = (rows: DailyRow[], event: DailyRow['event']) => rows.reduce((n, r) => (r.event === event ? n + r.users : n), 0);

const share = (part: number, whole: number) => (whole > 0 ? Math.min(100, Math.round((part / whole) * 1000) / 10) : null);

/** The time that a share of the people stayed under (0.5 is the median), assuming they are spread evenly inside a range. */
export function timeUnder(part: number, rows: DailyRow[], counted: 'completed_in' | 'loaded_in'): number | null {
  const ranges = new Map<number, { width: number; users: number }>();
  for (const { event, screenId, users } of rows) {
    if (event !== counted) continue;
    const [from = 0, to = 0] = screenId.split('-').map(Number);
    ranges.set(from, { width: Math.max(0, to - from), users: users + (ranges.get(from)?.users ?? 0) });
  }
  const wanted = [...ranges.values()].reduce((n, r) => n + r.users, 0) * part;
  let before = 0;
  for (const [from, { width, users }] of [...ranges].sort(([a], [b]) => a - b)) {
    if (before + users >= wanted) return Math.round(from + (width * (wanted - before)) / users);
    before += users;
  }
  return null;
}

/** The metric over some rows. Null when there's nothing to measure. */
export function measure(rows: DailyRow[], metric: Metric): number | null {
  if (metric === 'time') return timeUnder(0.5, rows, 'completed_in');
  if (metric === 'load') return timeUnder(0.5, rows, 'loaded_in');
  if (metric === 'notifications') {
    const allowed = sum(rows, 'notifications_allowed');
    return share(allowed, allowed + sum(rows, 'notifications_denied'));
  }
  if (metric === 'fallback') {
    const older = sum(rows, 'opened_saved') + sum(rows, 'opened_bundled');
    return share(older, older + sum(rows, 'opened_latest'));
  }
  const starts = sum(rows, 'flow_started');
  if (metric === 'starts') return starts;
  const completed = sum(rows, 'flow_completed');
  if (metric === 'completed') return completed;
  return share(completed, starts);
}

const within = (rows: DailyRow[], { from, to }: Bucket) => rows.filter((r) => r.day >= from && r.day <= to);
export const onPlatform = (rows: DailyRow[], platform: PlatformFilter) => (platform === 'all' ? rows : rows.filter((r) => r.platform === platform));

/** The app versions in some rows, newest first: 2.10 comes before 2.9. */
export function versionsIn(rows: DailyRow[]): string[] {
  return [...new Set(rows.flatMap((r) => r.appVersion ?? []))].sort((a, b) => b.localeCompare(a, 'en', { numeric: true }));
}

/**
 * Gives counts from before versions were kept the version that was live that day. On the day of a
 * publish people had either, so those stay without one, as do days before the first known publish.
 */
export function withFlowVersions(rows: DailyRow[], versions: FlowVersion[]): DailyRow[] {
  const byFlow = new Map<string, FlowVersion[]>();
  for (const v of versions) byFlow.set(v.variantId, [...(byFlow.get(v.variantId) ?? []), v]);
  return rows.map((row) => {
    if (row.flowVersion !== undefined || !row.day) return row;
    const published = (byFlow.get(row.variantId) ?? []).filter((v) => v.day <= row.day);
    const live = published.reduce<FlowVersion | null>((newest, v) => (newest && newest.version > v.version ? newest : v), null);
    if (!live || (live.day === row.day && live.version > 1)) return row;
    return { ...row, flowVersion: live.version };
  });
}

/** The versions people had of each flow, newest first. Leaves out flows with only one, as there's nothing to tell apart. */
export function flowVersionsIn(rows: DailyRow[], flows: Array<{ variantId: string }>): Array<{ variantId: string; version: number }> {
  return flows.flatMap(({ variantId }) => {
    const versions = [...new Set(rows.flatMap((r) => (r.variantId === variantId && r.flowVersion ? [r.flowVersion] : [])))];
    return versions.length < 2 ? [] : versions.sort((a, b) => b - a).map((version) => ({ variantId, version }));
  });
}

const MAX_SERIES = 4;

/** The lines of a chart. With more than four flows or campaigns, the ones with the most starts get a line and the rest share one. The four newest app versions do. */
export function toSeries(
  rows: DailyRow[],
  metric: Metric,
  breakdown: Breakdown,
  buckets: Bucket[],
  /** The flows by variant, or the campaigns by placement. */
  groups: Array<{ id: string; name: string }>,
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
  if (breakdown === 'version') {
    const newest = versionsIn(shown).slice(0, MAX_SERIES);
    // One grey line: two would look the same.
    const rest = shown.filter((r) => !r.appVersion || !newest.includes(r.appVersion));
    const known = rest.filter((r) => r.appVersion).length;
    const label = known === 0 ? 'Unknown' : known === rest.length ? 'Older versions' : 'Older or unknown';
    return [
      ...newest.map((v, i) => line(v, v, i + 1, shown.filter((r) => r.appVersion === v))),
      ...(rest.length > 0 ? [line('rest', label, 0, rest)] : []),
    ];
  }
  const groupOf = (r: DailyRow) => (breakdown === 'campaign' ? r.placement : r.variantId);
  const startsOf = (id: string) => sum(shown.filter((r) => groupOf(r) === id), 'flow_started');
  const active = groups.filter((g) => shown.some((r) => groupOf(r) === g.id));
  const top = active.length <= MAX_SERIES ? active : [...active].sort((a, b) => startsOf(b.id) - startsOf(a.id)).slice(0, MAX_SERIES);
  // In their own order, so a color stays with its flow when the filters change.
  const kept = active.filter((g) => top.includes(g));
  const rest = shown.filter((r) => !kept.some((g) => g.id === groupOf(r)));
  return [
    ...kept.map((g, i) => line(g.id, g.name, i + 1, shown.filter((r) => groupOf(r) === g.id))),
    ...(rest.length > 0 ? [line('rest', breakdown === 'campaign' ? 'Other campaigns' : 'Other flows', 0, rest)] : []),
  ];
}

/** "+12%", "+3.1 points" or null when there's nothing earlier to compare with. */
export function changeLabel(now: number | null, before: number | null, metric: Metric): string | null {
  if (now === null || before === null || (unitOf(metric) !== 'percent' && before === 0)) return null;
  const percent = unitOf(metric) === 'percent';
  const diff = percent ? Math.round((now - before) * 10) / 10 : Math.round(((now - before) / before) * 100);
  if (diff === 0) return 'Same as before';
  const sign = diff > 0 ? '+' : '−';
  return percent ? `${sign}${Math.abs(diff)} points` : `${sign}${Math.abs(diff)}%`;
}

/** What changed in each bucket, in words. A flow published more than once shows its last version. */
export function toMarks(changes: ChangeRow[], buckets: Bucket[], flows: Array<{ id: string; name: string }>): string[][] {
  return buckets.map(({ from, to }) => {
    const own = changes.filter((c) => c.day >= from && c.day <= to);
    const published = new Map<string, number>();
    for (const { kind, variantId = '', version = 0 } of own) {
      if (kind === 'published') published.set(variantId, Math.max(version, published.get(variantId) ?? 0));
    }
    return [
      ...[...published].map(([id, version]) => `Published “${flows.find((f) => f.id === id)?.name ?? id}”${version ? ` (v${version})` : ''}`),
      ...(own.some((c) => c.kind === 'split') ? ['Changed the split for everyone else'] : []),
      ...(own.some((c) => c.kind === 'audiences') ? ['Changed audiences'] : []),
    ];
  });
}

export interface FunnelScreen {
  screenId: string;
  views: number;
  conversionFromStart: number;
  /** People who tapped Skip or Back on this screen. */
  skipped: number;
  wentBack: number;
}

export function toFunnel(rows: DailyRow[], flow: Flow): { starts: number; completed: number; steps: FunnelScreen[] } {
  const own = rows.filter((r) => r.variantId === flow.variantId);
  const starts = sum(own, 'flow_started');
  return {
    starts,
    completed: sum(own, 'flow_completed'),
    steps: flow.screens.map(({ id: screenId }) => {
      const here = own.filter((r) => r.screenId === screenId);
      const views = sum(here, 'screen_viewed');
      return {
        screenId,
        views,
        conversionFromStart: starts > 0 ? Math.min(100, Math.round((views / starts) * 100)) : 0,
        skipped: sum(here, 'skipped'),
        wentBack: sum(here, 'went_back'),
      };
    }),
  };
}

export interface QuizAnswers {
  id: string;
  /** What the answers are stored under. Flows that ask the same thing share it. */
  key: string;
  question: string;
  multiple: boolean;
  answered: number;
  options: Array<{ id: string; label: string; users: number; share: number }>;
}

/** Each quiz of a flow, in order, with how many people picked each option. */
export function toAnswers(rows: DailyRow[], flow: Flow): QuizAnswers[] {
  const own = rows.filter((r) => r.variantId === flow.variantId);
  const count = (event: DailyRow['event'], screenId: string) => sum(own.filter((r) => r.screenId === screenId), event);
  return flow.screens.flatMap((screen) =>
    screen.blocks.flatMap((block): QuizAnswers[] => {
      if (block.type !== 'quiz_single' && block.type !== 'quiz_multi') return [];
      const answered = count('answered', block.answerKey);
      return [
        {
          id: block.id,
          key: block.answerKey,
          question: block.question || screen.name,
          multiple: block.type === 'quiz_multi',
          answered,
          options: block.options.map(({ id, label }) => {
            const users = count('chose', `${block.answerKey}:${id}`);
            return { id, label, users, share: answered > 0 ? Math.min(100, Math.round((users / answered) * 100)) : 0 };
          }),
        },
      ];
    }),
  );
}

export interface QuizComparison {
  id: string;
  question: string;
  multiple: boolean;
  /** The flows that ask it, with how many people answered. */
  flows: Array<{ id: string; name: string; answered: number }>;
  /** Every option any of them has. A flow without the option has no cell. */
  options: Array<{ id: string; label: string; cells: Array<{ users: number; share: number } | null> }>;
}

/** The quizzes of some flows side by side. Two are one question when they share the answer key and an option. */
export function compareAnswers(rows: DailyRow[], flows: Flow[]): QuizComparison[] {
  const questions: Array<Array<{ flow: Flow; quiz: QuizAnswers }>> = [];
  for (const flow of flows) {
    for (const quiz of toAnswers(rows, flow)) {
      const has = (o: { id: string }) => quiz.options.some((own) => own.id === o.id);
      const asked = questions.find((q) => q[0]!.quiz.key === quiz.key && q.some((a) => a.flow === flow || a.quiz.options.some(has)));
      const same = asked?.find((a) => a.flow === flow);
      // A flow can ask twice under one key, for example on two branches. The counts are shared.
      if (same) same.quiz = { ...same.quiz, options: [...same.quiz.options, ...quiz.options.filter((o) => !same.quiz.options.some((s) => s.id === o.id))] };
      else if (asked) asked.push({ flow, quiz });
      else questions.push([{ flow, quiz }]);
    }
  }
  return questions.map((asked) => {
    const labels = new Map<string, string>();
    for (const { quiz } of asked) for (const o of quiz.options) if (!labels.has(o.id)) labels.set(o.id, o.label);
    return {
      id: `${asked[0]!.flow.variantId}:${asked[0]!.quiz.id}`,
      question: asked[0]!.quiz.question,
      multiple: asked.some((a) => a.quiz.multiple),
      flows: asked.map(({ flow, quiz }) => ({ id: flow.variantId, name: flow.name, answered: quiz.answered })),
      options: [...labels].map(([id, label]) => ({
        id,
        label,
        cells: asked.map(({ quiz }) => {
          const own = quiz.options.find((o) => o.id === id);
          return own ? { users: own.users, share: own.share } : null;
        }),
      })),
    };
  });
}

/** The top of the axis and its three or four gridlines, on round numbers. */
export function axisTicks(max: number, unit: Unit): number[] {
  if (unit === 'percent') return [0, 25, 50, 75, 100];
  if (unit === 'seconds') {
    const step = [5, 15, 30, 60, 120, 300, 600].find((s) => s * 4 >= max) ?? 600;
    return Array.from({ length: Math.max(1, Math.ceil(max / step)) + 1 }, (_, i) => i * step);
  }
  const target = Math.max(1, max) / 4;
  const power = 10 ** Math.floor(Math.log10(target));
  const step = Math.max(1, [1, 2, 5, 10].map((n) => n * power).find((s) => s >= target)!);
  return Array.from({ length: Math.ceil(Math.max(1, max) / step) + 1 }, (_, i) => i * step);
}
