import { chooseVariant, type AnalyticsEvent, type Flow, type PlacementConfig, type SplitPlatform } from '@kopees/core';
import type { FunnelStepMetric, VariantFunnel } from './store.js';

/** Where a person was first counted. Anything that isn't iOS or Android is `other`. */
export type FunnelPlatform = SplitPlatform | 'other';

export function toFunnelPlatform(platform: string | undefined): FunnelPlatform {
  return platform === 'ios' || platform === 'android' ? platform : 'other';
}

/** What an app showed: the latest flow, or a saved or bundled one because the latest didn't arrive in time. */
type Shown = 'latest' | 'saved' | 'bundled';
const toShown = (value: unknown): Shown | null => (value === 'latest' || value === 'saved' || value === 'bundled' ? value : null);

/** One step of one flow. `screenId` is empty for steps that belong to the whole flow. */
export interface FunnelStep {
  placement: string;
  variantId: string;
  event: 'flow_started' | 'screen_viewed' | 'flow_completed' | 'notifications_allowed' | 'notifications_denied' | 'completed_in' | 'loaded_in' | 'skipped' | 'went_back' | 'answered' | 'chose' | `opened_${Shown}`;
  /** For `skipped` and `went_back`, the screen the person left. For `answered`, the quiz's answer key; for `chose`, that and the option (`goal:sleep`). For `completed_in`, a range of seconds (`30-45`), and for `loaded_in`, of milliseconds. */
  screenId: string;
}

/**
 * What an event counts as. Answers to the notification prompt count by what the person chose,
 * so someone who changes their mind is in both. Other permissions aren't counted.
 */
export function countedAs({ event, properties }: AnalyticsEvent): FunnelStep['event'] | null {
  if (event === 'flow_started' || event === 'screen_viewed' || event === 'flow_completed') return event;
  if (event !== 'permission_responded' || properties?.type !== 'push') return null;
  if (properties.result === 'granted') return 'notifications_allowed';
  return properties.result === 'denied' ? 'notifications_denied' : null;
}

export interface FunnelCount extends FunnelStep {
  platform: FunnelPlatform;
  /** People who reached this step, each counted once. */
  users: number;
}

/** Which version of the flow people had. Missing for counts from before this was kept, 0 when it isn't known. */
interface PerVersion {
  flowVersion?: number;
}

/**
 * How many versions back from the live one get their own count. Anyone holding an app's
 * publishable key can send made-up ones, so the rest count together as 0.
 */
export const MAX_FLOW_VERSIONS_BACK = 20;

/** Older SDKs don't say which version they showed. Most phones have the live one. */
function countedVersion(sent: number | undefined, live: number): number {
  if (sent === undefined) return live;
  return sent <= live && sent > live - MAX_FLOW_VERSIONS_BACK ? sent : 0;
}

/** A version of a flow that was published. */
export interface FlowVersion {
  variantId: string;
  version: number;
  /** `2026-12-22` */
  day: string;
}

/** People who first reached a step on one day (UTC, by the server's clock: phones can be wrong). */
export interface DailyCount extends FunnelCount, PerVersion {
  /** `2026-12-22` */
  day: string;
  /** The version of the app they had. Missing when the app didn't send one. */
  appVersion?: string;
}

/**
 * App versions counted per placement and day. Anyone holding an app's publishable key can send
 * made-up ones, so people on any further version count without one.
 */
export const MAX_DAILY_VERSIONS = 20;

/** Something that changed what a placement shows, noted once per day (UTC). */
export interface PlacementChange {
  placement: string;
  day: string;
  /** `split` is the placement's own traffic split, `audiences` its campaign's audiences. */
  kind: 'published' | 'split' | 'audiences';
  /** The published flow and its newest version that day. */
  variantId?: string;
  version?: number;
  /** Who published it, as in `actorOf` (app.ts). */
  by?: string;
}

/** People who reached a step because a campaign gave them the flow. */
export interface CampaignCount extends FunnelCount, PerVersion {
  campaignId: string;
}

/**
 * Says which campaign each event belongs to. New SDKs send it back; it counts only when the
 * campaign is open on that placement. For older SDKs it's worked out the way the flow was
 * chosen, and only when that gives the flow the person has.
 */
export async function attributeEvents(
  batch: AnalyticsEvent[],
  configs: PlacementConfig[],
  platform: FunnelPlatform,
  /** Ids of a placement's campaigns that haven't ended. Paused ones aren't in the config. */
  openCampaigns: (placement: string) => Promise<ReadonlySet<string>>,
): Promise<AnalyticsEvent[]> {
  const byPlacement = new Map(configs.map((c) => [c.placement, c]));
  const open = new Map<string, ReadonlySet<string>>();
  const out: AnalyticsEvent[] = [];
  for (const { campaignId, ...event } of batch) {
    const config = byPlacement.get(event.placement);
    let id: string | null = null;
    if (campaignId === undefined) {
      const chosen = config?.campaigns ? chooseVariant(config, event.userId, platform) : undefined;
      if (chosen?.variant.id === event.variantId) id = chosen.campaignId;
    } else if (campaignId !== null && config) {
      if (!open.has(event.placement)) open.set(event.placement, await openCampaigns(event.placement));
      if (open.get(event.placement)!.has(campaignId)) id = campaignId;
    }
    out.push(id ? { ...event, campaignId: id } : event);
  }
  return out;
}

export const dayOf = (time: number): string => new Date(time).toISOString().slice(0, 10);

/** In seconds. */
const TIME_STEPS = [0, 10, 20, 30, 45, 60, 90, 120, 180, 240, 300, 600, 1200, 1800];
/** In milliseconds. Finest around the SDK's own time limit of 700 ms. */
const LOAD_STEPS = [0, 50, 100, 150, 200, 300, 400, 500, 600, 700, 800, 1000, 1500, 2000, 3000, 5000];

/**
 * The range a time falls in, such as `30-45`, or `1800-` for the last step and more. Counting
 * ranges gives a typical time without keeping anyone's own.
 */
function rangeOf(time: unknown, steps: number[], unitMs: number): string | null {
  if (typeof time !== 'number' || !(time >= 0)) return null;
  const to = steps.find((step) => time < step * unitMs);
  return to === undefined ? `${steps.at(-1)}-` : `${steps[steps.indexOf(to) - 1]}-${to}`;
}

/** The options of a flow's quizzes, by answer key. Light and dark mode can have their own. */
function quizOptions(flow: Flow): Map<string, Set<string>> {
  const byKey = new Map<string, Set<string>>();
  for (const block of flow.screens.flatMap((s) => s.blocks)) {
    if (block.type !== 'quiz_single' && block.type !== 'quiz_multi') continue;
    const known = byKey.get(block.answerKey) ?? new Set();
    byKey.set(block.answerKey, known);
    for (const { id } of [...block.options, ...(block.modes?.light?.options ?? []), ...(block.modes?.dark?.options ?? [])]) known.add(id);
  }
  return byKey;
}

/** How long a step took, counted when the person first reaches that step. */
export interface TimedStep {
  event: 'completed_in' | 'loaded_in';
  range: string;
}

type FunnelHit = FunnelStep & { flowVersion: number; timed?: TimedStep; userId: string; timestamp: number; campaignId?: string | null };

/**
 * The steps a batch reached. Only published flows and their screens count: anyone holding an
 * app's publishable key can send events, so made-up names must not grow the stored counts.
 */
export function funnelHits(batch: AnalyticsEvent[], configs: PlacementConfig[]): FunnelHit[] {
  const flows = new Map(
    configs.flatMap((c) =>
      c.variants.map((v) => [JSON.stringify([c.placement, v.id]), { screens: new Set(v.flow.screens.map((s) => s.id)), version: v.flow.version }] as const),
    ),
  );
  const placements = new Set(configs.map((c) => c.placement));
  // Only worked out for batches with an answer in them.
  const quizzes = new Map<string, Map<string, Set<string>>>();
  const quizzesOf = (key: string, placement: string, variantId: string) => {
    const known = quizzes.get(key);
    if (known) return known;
    const flow = configs.find((c) => c.placement === placement)?.variants.find((v) => v.id === variantId)?.flow;
    const found = flow ? quizOptions(flow) : new Map<string, Set<string>>();
    quizzes.set(key, found);
    return found;
  };
  return batch.flatMap((received): FunnelHit[] => {
    const { placement, variantId, screenId = '', userId, timestamp, campaignId, properties } = received;
    const event = countedAs(received);
    const flowKey = JSON.stringify([placement, variantId]);
    const live = flows.get(flowKey);
    const screens = live?.screens;
    const flowVersion = live ? countedVersion(received.flowVersion, live.version) : 0;
    const shown = event === 'flow_started' ? toShown(properties?.shown) : null;
    // Apps can bundle a flow that was never published. Those count together, without a flow.
    if (!screens && shown === 'bundled' && placements.has(placement)) return [{ placement, variantId: '', event: 'opened_bundled', screenId: '', userId, timestamp, flowVersion }];
    if (screens && received.event === 'answer_selected') {
      const { key, value } = properties ?? {};
      const options = typeof key === 'string' ? quizzesOf(flowKey, placement, variantId).get(key) : undefined;
      if (!options) return [];
      const chosen = [...new Set<unknown>(Array.isArray(value) ? value : [value])].filter((v): v is string => typeof v === 'string' && options.has(v));
      if (chosen.length === 0) return [];
      const answer = { placement, variantId, userId, timestamp, campaignId, flowVersion };
      return [{ ...answer, event: 'answered', screenId: String(key) }, ...chosen.map((v): FunnelHit => ({ ...answer, event: 'chose', screenId: `${String(key)}:${v}` }))];
    }
    if (!screens || !event) return [];
    const hit = { placement, variantId, userId, timestamp, campaignId, flowVersion };
    if (shown) return [{ ...hit, event, screenId: '' }, { ...hit, event: `opened_${shown}`, screenId: '' }];
    // The event a skip or back tap led to says which screen it was on.
    const { from, via } = properties ?? {};
    const left = via === 'skip' ? 'skipped' : via === 'back' ? 'went_back' : null;
    const taps: FunnelHit[] = left && typeof from === 'string' && screens.has(from) ? [{ ...hit, event: left, screenId: from }] : [];
    if (event === 'screen_viewed') {
      if (!screens.has(screenId)) return taps;
      // Only the first screen waits for the flow to load.
      const range = properties?.first === true ? rangeOf(properties.readyMs, LOAD_STEPS, 1) : null;
      return [{ ...hit, event, screenId, ...(range ? { timed: { event: 'loaded_in', range } } : {}) }, ...taps];
    }
    if (event !== 'flow_completed') return [{ ...hit, event, screenId: '' }];
    const range = rangeOf(properties?.durationMs, TIME_STEPS, 1000);
    return [{ ...hit, event, screenId: '', ...(range ? { timed: { event: 'completed_in', range } } : {}) }, ...taps];
  });
}

/** Each flow's results, for everyone or for one platform. */
export function buildFunnel(config: PlacementConfig, counts: FunnelCount[], platform?: FunnelPlatform): VariantFunnel[] {
  const rows = counts.filter((c) => c.placement === config.placement && (!platform || c.platform === platform));
  const users = (variantId: string, event: FunnelStep['event'], screenId = '') =>
    rows
      .filter((r) => r.variantId === variantId && r.event === event && r.screenId === screenId)
      .reduce((sum, r) => sum + r.users, 0);

  return config.variants.map((variant) => {
    const starts = users(variant.id, 'flow_started');
    const completions = users(variant.id, 'flow_completed');
    // Events can get lost on the way, so a later step may count more people than started.
    const rate = (n: number) => (starts > 0 ? Math.min(100, Math.round((n / starts) * 100)) : 0);
    return {
      variantId: variant.id,
      starts,
      completions,
      completionRate: rate(completions),
      steps: variant.flow.screens.map((screen): FunnelStepMetric => {
        const views = users(variant.id, 'screen_viewed', screen.id);
        return { screenId: screen.id, views, conversionFromStart: rate(views) };
      }),
    };
  });
}
