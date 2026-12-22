import { getScreenOutgoingTransitions, type Flow, type SplitPlatform } from '@kopees/core';
import type { VariantFunnelSummary } from '@kopees/mcp';
import { apiFetch } from './apiConfig';

/** One flow's results: people are counted once per step, since the flow was first published. */
export type FlowResults = VariantFunnelSummary;

/** The results of every flow published on a placement. */
export async function fetchResults(placement: string, platform?: SplitPlatform): Promise<FlowResults[]> {
  const query = platform ? `?platform=${platform}` : '';
  const res = await apiFetch(`/v1/studio/analytics/${encodeURIComponent(placement)}${query}`);
  if (!res.ok) throw new Error(`The request failed (${res.status}).`);
  return ((await res.json()) as { variants: FlowResults[] }).variants;
}

const number = new Intl.NumberFormat('en-US');
export const formatCount = (n: number): string => number.format(n);

/** One flow's results in several places, added up. Someone who got it in two counts twice. */
export function addResults(all: FlowResults[]): FlowResults | null {
  const [first, ...rest] = all;
  if (!first) return null;
  if (rest.length === 0) return first;
  const views = new Map<string, number>();
  for (const { steps } of all) for (const s of steps) views.set(s.screenId, (views.get(s.screenId) ?? 0) + s.views);
  const starts = all.reduce((n, r) => n + r.starts, 0);
  const completions = all.reduce((n, r) => n + r.completions, 0);
  const rate = (n: number) => (starts > 0 ? Math.min(100, Math.round((n / starts) * 1000) / 10) : 0);
  return { variantId: first.variantId, starts, completions, completionRate: rate(completions), steps: [...views].map(([screenId, v]) => ({ screenId, views: v, conversionFromStart: rate(v) })) };
}

/** True when everyone sees the same screens in order, so fewer people on the next one means they left. */
export function isLinear(flow: Flow): boolean {
  return (
    flow.entryScreenId === flow.screens[0]?.id &&
    flow.screens.every((screen, i) => {
      const next = flow.screens[i + 1];
      return !next || getScreenOutgoingTransitions(flow, screen).every((t) => t.target === next.id);
    })
  );
}

/** The screen the most people leave on, or null when nobody leaves. Only for linear flows. */
export function biggestDrop(steps: FlowResults['steps']): { screenId: string; lost: number } | null {
  let worst: { screenId: string; lost: number } | null = null;
  steps.forEach((step, i) => {
    const lost = step.views - (steps[i + 1]?.views ?? step.views);
    if (lost > (worst?.lost ?? 0)) worst = { screenId: step.screenId, lost };
  });
  return worst;
}
