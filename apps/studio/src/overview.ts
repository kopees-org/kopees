import { addDays, bucketsFor, changeLabel, measure, onPlatform, type DailyRow, type Metric, type PlatformFilter, type Range } from './analytics';
import { isLive, type Campaign } from './campaigns';
import { liveUses, type FlowCard } from './homeCards';

export interface Tile {
  metric: Metric;
  value: number | null;
  /** Against the same number of days before. */
  change: string | null;
  points: Array<number | null>;
}

export interface CampaignNumbers {
  campaign: Campaign;
  starts: number;
  completed: number;
  rate: number | null;
}

/** The numbers of one period. `rows` has the rows of each placement, for this period and the one before it. */
export function summarize(rows: Map<string, DailyRow[]>, campaigns: Campaign[], range: Range, today: string, platform: PlatformFilter): { tiles: Tile[]; campaigns: CampaignNumbers[] } {
  const start = addDays(today, 1 - range);
  const all = onPlatform([...rows.values()].flat(), platform);
  const now = all.filter((r) => r.day >= start);
  const before = all.filter((r) => r.day < start);
  const buckets = bucketsFor(range, today).map(({ from, to }) => now.filter((r) => r.day >= from && r.day <= to));
  return {
    tiles: (['starts', 'completed', 'rate'] as const).map((metric) => {
      const value = measure(now, metric);
      return { metric, value, change: changeLabel(value, measure(before, metric), metric), points: buckets.map((b) => measure(b, metric)) };
    }),
    campaigns: campaigns
      .filter(isLive)
      .map((campaign) => {
        const own = onPlatform(rows.get(campaign.placement) ?? [], platform).filter((r) => r.day >= start);
        return { campaign, starts: measure(own, 'starts') ?? 0, completed: measure(own, 'completed') ?? 0, rate: measure(own, 'rate') };
      })
      .sort((a, b) => b.starts - a.starts || a.campaign.name.localeCompare(b.campaign.name)),
  };
}

export type StepId = 'flow' | 'campaign' | 'connect';

/** What a new workspace still has to do, or null when it's all done. `connected` is null while unknown. */
export function setupSteps(cards: FlowCard[], campaigns: Campaign[], connected: boolean | null): Array<{ id: StepId; done: boolean }> | null {
  const steps = [
    { id: 'flow' as const, done: cards.some((c) => !c.archived) },
    { id: 'campaign' as const, done: campaigns.some(isLive) || cards.some((c) => liveUses(c) > 0) },
    // People who started a flow did it in an app, even one that's quiet now.
    { id: 'connect' as const, done: connected !== false || campaigns.some((c) => c.starts > 0) },
  ];
  return steps.every((s) => s.done) ? null : steps;
}

/**
 * A sparkline's path in a `width` × `height` box, broken where a value is missing, and its last point.
 * It shows shape, not size, so it fills the box; small wobbles (under a quarter of the highest value) stay small.
 */
export function sparkline(points: Array<number | null>, width: number, height: number): { path: string; end: { x: number; y: number } | null } {
  const known = points.filter((p) => p !== null);
  const high = Math.max(...known);
  const low = Math.min(...known);
  const span = Math.max(high - low, high / 4, 1);
  const top = (high + low + span) / 2;
  const at = (v: number, i: number) => ({
    x: Math.round((points.length > 1 ? i / (points.length - 1) : 1) * width * 10) / 10,
    y: Math.round(((top - v) / span) * height * 10) / 10,
  });
  let path = '';
  let end: { x: number; y: number } | null = null;
  points.forEach((v, i) => {
    if (v === null) return;
    const p = at(v, i);
    path += `${i > 0 && points[i - 1] !== null ? 'L' : 'M'}${p.x} ${p.y}`;
    end = p;
  });
  return { path, end };
}
