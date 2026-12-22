/**
 * A/B tests: the published flows of a placement share users for a while, and the test says
 * which one more people finish.
 *
 * A test only counts people it gave a flow to. Otherwise a flow that has been live for a year
 * would be compared with one from this morning, and a flow in two tests would mix them.
 *
 * Tests are campaigns: several can run on a placement, in order, on top of its own split. A
 * person gets the first one that's for them, and the placement's split when none is.
 */
import type { CampaignRule, PlacementConfig, SplitPlatform } from '@kopees/core';
import { applyTraffic, type FlowRepository, type TrafficShares, type TrafficSplit, type VariantFunnel } from './store.js';

export type TestPlatform = 'all' | SplitPlatform;
/** What counts as success: finishing the flow, or reaching a screen every flow has. */
export type TestGoal = { type: 'completed' } | { type: 'screen'; screenId: string };

/** People who started a flow, and who reached the goal. */
interface Counts {
  starts: number;
  reached: number;
}

export interface FlowTest {
  id: string;
  name: string;
  placement: string;
  platform: TestPlatform;
  goal: TestGoal;
  /** The flows, the control first. `version` is what was published when the test started. */
  variants: Array<{ id: string; name: string; share: number; version: number }>;
  startedAt: string;
  endedAt: string | null;
  /** `split_changed`: someone changed who sees these flows, so the test stopped counting. */
  endedBy: 'person' | 'split_changed' | null;
  /** The flow made live when the test ended. */
  winner: string | null;
  /**
   * Runs on top of the placement's split. Absent on tests from before campaigns, which
   * replaced the split itself; those keep working that way until they end.
   */
  campaign?: true;
  /** Keeps its place in the order while people get the next campaign, or the split. */
  paused?: boolean;
  /** Lower ones are checked first. */
  order?: number;
  /** Counts at the start, for tests from before campaigns. Empty for campaigns. */
  baseline: Record<string, Counts>;
  /** Counts at the end. Null while running. */
  final: Record<string, Counts> | null;
}

export interface TestVariantResult extends Counts {
  id: string;
  name: string;
  share: number;
  /** Share of starters who reached the goal, 0 to 100 with one decimal. */
  rate: number;
  /** Chance that it beats the control, 0 to 100. Null for the control, or before anyone started. */
  chance: number | null;
  /** Published again since the test started, so its numbers mix versions. */
  changed: boolean;
}

export interface FlowTestReport extends Omit<FlowTest, 'baseline' | 'final' | 'variants' | 'paused' | 'order'> {
  paused: boolean;
  order: number;
  variants: TestVariantResult[];
  /** `collecting`: too early to tell, whatever the numbers look like. */
  verdict: { status: 'collecting' | 'winner' | 'no_difference'; variantId: string | null };
  /** People each flow needs before the verdict. */
  neededPerFlow: number;
}

export interface StartTestInput {
  name: string;
  placement: string;
  platform: TestPlatform;
  goal: TestGoal;
  controlId: string;
  /** Whole percentages that add up to 100. */
  shares: TrafficShares;
}

export class FlowTestError extends Error {
  constructor(
    message: string,
    readonly status: 400 | 404 | 409,
  ) {
    super(message);
    this.name = 'FlowTestError';
  }
}

/**
 * People per flow needed to see a difference of 5 points 4 times out of 5, at the usual 5%
 * error rate: 16 · p(1−p) / d², with p at its worst case of one half.
 */
export const NEEDED_PER_FLOW = 1_600;

/** Chance (0 to 1) that `a` truly has a higher rate than `b`: normal approximation of two Beta posteriors. */
export function chanceToBeat(a: Counts, b: Counts): number {
  const beta = ({ starts, reached }: Counts) => {
    const n = starts + 2;
    const mean = (Math.min(reached, starts) + 1) / n;
    return { mean, variance: (mean * (1 - mean)) / (n + 1) };
  };
  const [x, y] = [beta(a), beta(b)];
  return normalCdf((x.mean - y.mean) / Math.sqrt(x.variance + y.variance));
}

/** Abramowitz and Stegun 26.2.17; the error is below 1e-7. */
function normalCdf(z: number): number {
  const t = 1 / (1 + 0.2316419 * Math.abs(z));
  const poly = t * (0.31938153 + t * (-0.356563782 + t * (1.781477937 + t * (-1.821255978 + t * 1.330274429))));
  const tail = (Math.exp((-z * z) / 2) / Math.sqrt(2 * Math.PI)) * poly;
  return z >= 0 ? 1 - tail : tail;
}

/**
 * Names a winner only once every flow has enough people, so checking a test every day doesn't
 * make a lucky streak look like a result. The bar rises with the number of flows.
 */
export function judge(variants: Array<Counts & { id: string }>): FlowTestReport['verdict'] {
  if (variants.some((v) => v.starts < NEEDED_PER_FLOW)) return { status: 'collecting', variantId: null };
  // Nothing to compare with.
  if (variants.length < 2) return { status: 'collecting', variantId: null };
  const bar = 1 - 0.025 / (variants.length - 1);
  const winner = variants.find((v) => variants.every((o) => o === v || chanceToBeat(v, o) >= bar));
  return winner ? { status: 'winner', variantId: winner.id } : { status: 'no_difference', variantId: null };
}

/** Running and paused campaigns a placement can hold. */
export const MAX_RUNNING = 50;

/** The tests of one workspace. */
export class FlowTests {
  constructor(private readonly repo: FlowRepository) {}

  /** Every test with its results so far: running ones in the order apps check them, then ended ones, newest first. */
  async list(): Promise<FlowTestReport[]> {
    const tests = await this.repo.listTests();
    const reports = await Promise.all(tests.map((test) => this.report(test)));
    return reports.sort(
      (a, b) => Number(Boolean(a.endedAt)) - Number(Boolean(b.endedAt)) || (a.endedAt ? 0 : a.order - b.order) || b.startedAt.localeCompare(a.startedAt),
    );
  }

  /** Starts a test, after the ones already running. This changes what live apps show. */
  async start(input: StartTestInput): Promise<FlowTestReport> {
    const { placement, platform, goal, shares, controlId } = input;
    const config = await this.repo.getPlacement(placement);
    if (!config) throw new FlowTestError('Nothing is published on this placement', 404);
    const ids = Object.keys(shares).filter((id) => shares[id]! > 0);
    if (ids.length < 1) throw new FlowTestError('Give at least one flow users', 400);
    if (!ids.includes(controlId)) throw new FlowTestError('The control must be one of the flows in the test', 400);
    // Refuses unknown flows and shares that don't add up, before anything is saved.
    applyTraffic(config.variants, { shares });
    const running = await this.running(placement);
    if (running.length >= MAX_RUNNING) throw new FlowTestError(`A placement can hold ${MAX_RUNNING} campaigns`, 409);
    const flows = ids.map((id) => config.variants.find((v) => v.id === id));
    if (goal.type === 'screen' && !flows.every((v) => v?.flow.screens.some((s) => s.id === goal.screenId))) {
      throw new FlowTestError('Every published flow in the test needs the goal screen', 400);
    }
    const variants = [controlId, ...ids.filter((id) => id !== controlId)].map((id) => {
      const { flow } = config.variants.find((v) => v.id === id)!;
      return { id, name: flow.name, share: shares[id]!, version: flow.version };
    });
    const test: FlowTest = {
      id: `test_${crypto.randomUUID().replaceAll('-', '').slice(0, 12)}`,
      name: input.name,
      placement,
      platform,
      goal,
      variants,
      startedAt: new Date().toISOString(),
      endedAt: null,
      endedBy: null,
      winner: null,
      campaign: true,
      order: Math.max(-1, ...running.map((t) => t.order ?? 0)) + 1,
      baseline: {},
      final: null,
    };
    await this.repo.saveTest(test);
    await this.serve(placement);
    return this.report(test);
  }

  /** Pausing hands a test's people to the next one that's for them, or to the placement's split. */
  async setPaused(id: string, paused: boolean): Promise<FlowTestReport> {
    const test = await this.open(id);
    if (!test.campaign) throw new FlowTestError('This test started before campaigns, so it can only be ended', 409);
    const next = { ...test, paused };
    await this.repo.saveTest(next);
    await this.serve(test.placement);
    return this.report(next);
  }

  async rename(id: string, name: string): Promise<FlowTestReport> {
    const next = { ...(await this.open(id)), name };
    await this.repo.saveTest(next);
    return this.report(next);
  }

  /**
   * A new split. People who already have a flow keep it while it gets users (see `chooseVariant`).
   * Flows can join. One at 0% stops, and keeps its results.
   */
  async setShares(id: string, shares: TrafficShares): Promise<FlowTestReport> {
    const test = await this.open(id);
    if (!test.campaign) throw new FlowTestError('This test started before campaigns, so it can only be ended', 409);
    const missing = test.variants.find((v) => shares[v.id] === undefined);
    if (missing) throw new FlowTestError(`Send a share for “${missing.name}” too. 0 stops it.`, 400);
    const config = await this.repo.getPlacement(test.placement);
    applyTraffic(config?.variants ?? [], { shares });
    const { goal } = test;
    const joining = (config?.variants ?? []).filter((v) => (shares[v.id] ?? 0) > 0 && !test.variants.some((t) => t.id === v.id));
    if (goal.type === 'screen' && !joining.every((v) => v.flow.screens.some((s) => s.id === goal.screenId))) {
      throw new FlowTestError('Every published flow in the test needs the goal screen', 400);
    }
    const next = {
      ...test,
      variants: [
        ...test.variants.map((v) => ({ ...v, share: shares[v.id]! })),
        ...joining.map((v) => ({ id: v.id, name: v.flow.name, share: shares[v.id]!, version: v.flow.version })),
      ],
    };
    await this.repo.saveTest(next);
    await this.serve(test.placement);
    return this.report(next);
  }

  /** `ids` are the placement's running and paused campaigns, in the order apps should check them. */
  async reorder(placement: string, ids: string[]): Promise<void> {
    const campaigns = (await this.running(placement)).filter((t) => t.campaign);
    if (ids.length !== campaigns.length || new Set(ids).size !== ids.length || !campaigns.every((t) => ids.includes(t.id))) {
      throw new FlowTestError('Send every running campaign of the placement once', 400);
    }
    for (const test of campaigns) await this.repo.saveTest({ ...test, order: ids.indexOf(test.id) });
    await this.serve(placement);
  }

  /** The running tests that give a flow users, paused ones included. */
  async using(placement: string, variantId: string): Promise<FlowTest[]> {
    return (await this.running(placement)).filter((t) => t.variants.some((v) => v.id === variantId && v.share > 0));
  }

  private async open(id: string): Promise<FlowTest> {
    const test = (await this.repo.listTests()).find((t) => t.id === id);
    if (!test) throw new FlowTestError('Test not found', 404);
    if (test.endedAt) throw new FlowTestError('This test has already ended', 409);
    return test;
  }

  /** Hands the placement's running campaigns to the apps. */
  private async serve(placement: string): Promise<void> {
    const rules = (await this.running(placement))
      .filter((t) => t.campaign && !t.paused)
      .sort((a, b) => (a.order ?? 0) - (b.order ?? 0))
      .map((t): CampaignRule => ({
        id: t.id,
        audience: t.platform,
        shares: Object.fromEntries(t.variants.filter((v) => v.share > 0).map((v) => [v.id, v.share])),
      }));
    await this.repo.setCampaigns(placement, rules);
  }

  /**
   * Ends a test. With `winner`, that flow gets the placement's split for everyone the test
   * covered. Without, a campaign's people go back to that split.
   */
  async end(id: string, winner?: string): Promise<FlowTestReport> {
    const test = await this.open(id);
    if (winner !== undefined && !test.variants.some((v) => v.id === winner)) {
      throw new FlowTestError('The winner must be one of the flows in the test', 400);
    }
    const final = await this.counts(test);
    if (winner !== undefined) {
      const config = await this.repo.getPlacement(test.placement);
      if (!config) throw new FlowTestError('Nothing is published on this placement', 404);
      await this.repo.setTraffic(test.placement, splitFor(config, test.platform, { [winner]: 100 }));
    }
    const report = await this.finish(test, final, 'person', winner);
    if (test.campaign) await this.serve(test.placement);
    return report;
  }

  /**
   * Sets a split by hand. Campaigns run on top of it and carry on. A test from before
   * campaigns ends when its users change, and keeps its results.
   */
  async setTraffic(placement: string, traffic: TrafficSplit): Promise<PlacementConfig> {
    const running = (await this.running(placement)).filter((t) => !t.campaign);
    const finals = await Promise.all(running.map((test) => this.counts(test)));
    const config = await this.repo.setTraffic(placement, traffic);
    for (const [i, test] of running.entries()) {
      const platforms: SplitPlatform[] = test.platform === 'all' ? ['ios', 'android'] : [test.platform];
      const same =
        platforms.every((p) => sameSplit(test, traffic[p] ?? traffic.shares)) &&
        (test.platform !== 'all' || sameSplit(test, traffic.shares));
      if (!same) await this.finish(test, finals[i]!, 'split_changed');
    }
    return config;
  }

  private async finish(test: FlowTest, final: FlowTest['final'], endedBy: FlowTest['endedBy'], winner?: string): Promise<FlowTestReport> {
    const ended: FlowTest = { ...test, final, endedBy, endedAt: new Date().toISOString(), winner: winner ?? null };
    await this.repo.saveTest(ended);
    return this.report(ended);
  }

  private async running(placement: string): Promise<FlowTest[]> {
    return (await this.repo.listTests()).filter((t) => t.placement === placement && !t.endedAt);
  }

  /**
   * Each flow's counts. A campaign has its own. A test from before campaigns uses the flow's
   * counts since it was first published, on the platform the test covers, minus its baseline.
   */
  private async counts({ id, campaign, placement, platform, goal }: FlowTest): Promise<Record<string, Counts>> {
    const funnels = campaign
      ? await this.repo.getCampaignFunnel(placement, id)
      : await this.repo.getFunnel(placement, platform === 'all' ? undefined : platform);
    const reached = (f: VariantFunnel) =>
      goal.type === 'completed' ? f.completions : (f.steps.find((s) => s.screenId === goal.screenId)?.views ?? 0);
    return Object.fromEntries(funnels.map((f) => [f.variantId, { starts: f.starts, reached: reached(f) }]));
  }

  private async report(test: FlowTest): Promise<FlowTestReport> {
    const { baseline, final, variants, ...rest } = test;
    const now = final ?? (await this.counts(test));
    const live = final ? undefined : await this.repo.getPlacement(test.placement);
    const since = (id: string): Counts => ({
      starts: Math.max(0, (now[id]?.starts ?? 0) - (baseline[id]?.starts ?? 0)),
      reached: Math.max(0, (now[id]?.reached ?? 0) - (baseline[id]?.reached ?? 0)),
    });
    const control = since(variants[0]!.id);
    const results = variants.map(({ version, ...v }, i): TestVariantResult => {
      const counts = since(v.id);
      const published = live?.variants.find((p) => p.id === v.id)?.flow.version;
      return {
        ...v,
        ...counts,
        rate: counts.starts > 0 ? Math.min(100, Math.round((counts.reached / counts.starts) * 1000) / 10) : 0,
        chance: i === 0 || counts.starts === 0 || control.starts === 0 ? null : Math.round(chanceToBeat(counts, control) * 100),
        changed: published !== undefined && published !== version,
      };
    });
    return { ...rest, paused: test.paused ?? false, order: test.order ?? 0, variants: results, verdict: judge(results.filter((v) => v.share > 0)), neededPerFlow: NEEDED_PER_FLOW };
  }
}

/** The placement's split with `shares` for the platforms a test covers, and the rest as it is. */
function splitFor(config: PlacementConfig, platform: TestPlatform, shares: TrafficShares): TrafficSplit {
  if (platform === 'all') return { shares };
  const other: SplitPlatform = platform === 'ios' ? 'android' : 'ios';
  const own = (p: SplitPlatform): TrafficShares | undefined =>
    config.variants.some((v) => v.platformWeights?.[p] !== undefined)
      ? Object.fromEntries(config.variants.map((v) => [v.id, v.platformWeights?.[p] ?? 0]))
      : undefined;
  const current = own(other);
  return {
    shares: Object.fromEntries(config.variants.map((v) => [v.id, v.weight])),
    [platform]: shares,
    ...(current ? { [other]: current } : {}),
  };
}

function sameSplit(test: FlowTest, shares: TrafficShares): boolean {
  const wanted = new Map(test.variants.map((v) => [v.id, v.share]));
  return [...new Set([...wanted.keys(), ...Object.keys(shares)])].every((id) => (wanted.get(id) ?? 0) === (shares[id] ?? 0));
}
