import type { SplitPlatform } from '@kopees/core';
import type { FlowCard } from './homeCards';
import { formatCount } from './results';

export type TestPlatform = 'all' | SplitPlatform;
export type TestGoal = { type: 'completed' } | { type: 'screen'; screenId: string };

export interface TestVariant {
  id: string;
  name: string;
  share: number;
  starts: number;
  reached: number;
  rate: number;
  chance: number | null;
  changed: boolean;
}

/** An audience of a campaign with its results. The first variant is the one the others are compared with. */
export interface AbTest {
  id: string;
  name: string;
  placement: string;
  platform: TestPlatform;
  goal: TestGoal;
  variants: TestVariant[];
  startedAt: string;
  endedAt: string | null;
  endedBy: 'person' | 'split_changed' | null;
  winner: string | null;
  /** Absent on A/B tests from before campaigns: those can only be ended. */
  campaign?: true;
  paused: boolean;
  verdict: { status: 'collecting' | 'winner' | 'no_difference'; variantId: string | null };
  neededPerFlow: number;
}

export const PLATFORM_LABEL: Record<TestPlatform, string> = { all: 'Everyone', ios: 'iOS', android: 'Android' };

const points = new Intl.NumberFormat('en-US', { maximumFractionDigits: 1 });

/** The result in one sentence, and what to make of it. */
export function verdictText(test: AbTest): { title: string; detail: string } {
  const control = test.variants[0]!;
  const goal = test.goal.type === 'completed' ? 'finish it' : 'reach the goal screen';
  // Stopped flows keep their numbers, but the verdict doesn't wait for them.
  const active = test.variants.filter((v) => v.share > 0);
  if (active.length < 2) {
    return { title: 'One flow, so nothing to compare', detail: test.endedAt ? 'Everyone in this audience got the same flow.' : 'Add a second flow to see which one more people finish.' };
  }
  if (test.verdict.status === 'collecting') {
    const missing = Math.max(...active.map((v) => test.neededPerFlow - v.starts));
    const needed = `each flow needs ${formatCount(test.neededPerFlow)} people, and the smallest is ${formatCount(missing)} short`;
    return test.endedAt
      ? { title: 'Ended before there was a clear answer', detail: `For a fair answer, ${needed}.` }
      : { title: 'Too early to tell', detail: `The numbers can still swing: ${needed}.` };
  }
  if (test.verdict.status === 'no_difference') {
    return { title: 'No clear winner', detail: 'Every flow has enough people, and none is clearly better than all the others.' };
  }
  const winner = test.variants.find((v) => v.id === test.verdict.variantId)!;
  if (winner === control) return { title: `${control.name} is still the best`, detail: `More people ${goal} than any other flow in this audience.` };
  return {
    title: `${winner.name} wins`,
    detail: `${points.format(winner.rate - control.rate)} points more people ${goal} than ${control.name}, with a ${Math.min(99, winner.chance ?? 0)}% chance that it’s truly better.`,
  };
}

export const statusOf = (test: AbTest): 'Running' | 'Paused' | 'Ended' => (test.endedAt ? 'Ended' : test.paused ? 'Paused' : 'Running');

/** A placement's running and paused campaigns, in the order apps check them. The API sorts them. */
export function campaignsOn(tests: AbTest[], placement: string): AbTest[] {
  return tests.filter((t) => t.placement === placement && t.campaign && !t.endedAt);
}

/** Running campaigns that get some or all of the people a campaign for `platform` is for, when checked before it. */
export function takenBy(earlier: AbTest[], platform: TestPlatform): { some: AbTest[]; all: boolean } {
  const some = earlier.filter((t) => !t.paused && (t.platform === 'all' || platform === 'all' || t.platform === platform));
  return { some, all: some.some((t) => t.platform === 'all' || t.platform === platform) };
}

/** The ids with one moved up (-1) or down (1), or null at the end of the list. */
export function moved(ids: string[], id: string, by: -1 | 1): string[] | null {
  const from = ids.indexOf(id);
  const other = ids[from + by];
  if (from < 0 || other === undefined) return null;
  return ids.map((x) => (x === id ? other : x === other ? id : x));
}

/** Screens every one of these flows has, so each can be measured on them. The entry screen is left out: everyone sees it. */
export function commonScreens(cards: FlowCard[]): Array<{ id: string; name: string }> {
  const [first, ...rest] = cards;
  if (!first) return [];
  return first.flow.screens
    .filter((s) => s.id !== first.flow.entryScreenId && rest.every((c) => c.flow.screens.some((o) => o.id === s.id)))
    .map(({ id, name }) => ({ id, name }));
}
