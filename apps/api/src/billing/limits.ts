/**
 * Holds a workspace to its plan by watching what it saves. Studio, the API and AI agents all
 * save through the same FlowRepository, so one check covers them.
 *
 * Nothing here is ever asked when an app loads a flow, and nothing that's already live is taken
 * away. A change is refused only when it adds something the plan has no room for. So after moving
 * to a smaller plan everything keeps running, and can still be edited, stopped or published again.
 */
import type { PlacementConfig, SplitPlatform } from '@kopees/core';
import type { FlowLink } from '../campaigns.js';
import type { FlowTest } from '../flowTests.js';
import { dayOf } from '../funnel.js';
import { applyTraffic, publishedShare, reachesUsers, type FlowRepository } from '../store.js';
import { upgradeHint, type PlanLimits } from './plans.js';

export class PlanLimitError extends Error {
  constructor(
    /** Which limit, so Studio can offer the plans that have more of it. */
    readonly limit: keyof PlanLimits,
    plan: PlanLimits,
    what: string,
  ) {
    super(`${what}${upgradeHint(limit, plan)}`);
    this.name = 'PlanLimitError';
  }
}

/** What a workspace has live, in the terms plans use. */
export interface LiveUse {
  liveFlows: number;
  campaigns: number;
}

export interface PeopleUse {
  /** People who opened a flow this calendar month (UTC). */
  people: number;
  /** Over the plan's people for the second month in a row, so nothing new can be published. */
  publishingPaused: boolean;
}

/** A campaign nobody opened for this long doesn't count, so a test placement doesn't use up the plan. */
const IN_USE_DAYS = 30;
const DAY_MS = 86_400_000;

const monthOf = (time: number): string => dayOf(time).slice(0, 7);

function monthBefore(month: string): string {
  const [year, number] = month.split('-').map(Number) as [number, number];
  return monthOf(Date.UTC(year, number - 2, 1));
}

interface Live {
  placements: PlacementConfig[];
  tests: FlowTest[];
  links: FlowLink[];
}

const isRunning = (test: FlowTest): boolean => Boolean(test.campaign) && !test.endedAt && !test.paused;

/** Flows and campaigns that reach people, among the placements in use. */
function countLive({ placements, tests, links }: Live, inUse: ReadonlySet<string>): LiveUse {
  const flows = new Set<string>();
  const campaigns = new Set<string>();
  for (const { placement, variants } of placements) {
    if (!inUse.has(placement)) continue;
    const given = new Set(tests.filter((t) => t.placement === placement && isRunning(t)).flatMap((t) => t.variants.filter((v) => v.share > 0).map((v) => v.id)));
    for (const variant of variants) {
      if (!reachesUsers(variant) && !given.has(variant.id)) continue;
      campaigns.add(placement);
      // One flow in two campaigns is still one flow.
      const home = links.find((l) => l.placement === placement && l.variantId === variant.id)?.home ?? { placement, variantId: variant.id };
      flows.add(JSON.stringify([home.placement, home.variantId]));
    }
  }
  return { liveFlows: flows.size, campaigns: campaigns.size };
}

async function placementsInUse(repo: FlowRepository, placements: PlacementConfig[], now: number): Promise<Set<string>> {
  const [from, to] = [dayOf(now - IN_USE_DAYS * DAY_MS), dayOf(now)];
  const known = new Set(placements.map((p) => p.placement));
  const opened = (await repo.getDailyOfAll(from, to)).filter((c) => c.event === 'flow_started' && known.has(c.placement));
  return new Set(opened.map((c) => c.placement));
}

const readLive = async (repo: FlowRepository): Promise<Live> => {
  const [placements, tests, links] = await Promise.all([repo.listPlacements(), repo.listTests(), repo.listLinks()]);
  return { placements, tests, links };
};

export async function liveUse(repo: FlowRepository, now = Date.now()): Promise<LiveUse> {
  const live = await readLive(repo);
  return countLive(live, await placementsInUse(repo, live.placements, now));
}

export async function peopleUse(repo: FlowRepository, limit: number | null, now = Date.now()): Promise<PeopleUse> {
  const month = monthOf(now);
  const people = await repo.countPeople(month);
  const over = limit !== null && people > limit;
  return { people, publishingPaused: over && (await repo.countPeople(monthBefore(month))) > limit };
}

/** iOS and Android people get different flows. */
const splitsPlatforms = ({ variants }: Pick<PlacementConfig, 'variants'>): boolean =>
  variants.some((v) => (v.platformWeights?.ios ?? v.weight) !== (v.platformWeights?.android ?? v.weight));

const plural = (n: number, one: string, many: string): string => `${n.toLocaleString('en-US')} ${n === 1 ? one : many}`;

/** `limits` is asked at every change, because the plan can change in between. */
export function withPlanLimits<T extends FlowRepository>(repo: T, limits: () => Promise<PlanLimits | null>): T {
  /** Refuses when `change` adds a live flow or campaign the plan has no room for. */
  const makeRoom = async (plan: PlanLimits, placement: string, change: (live: Live) => Live) => {
    if (plan.liveFlows === null && plan.campaigns === null) return;
    const before = await readLive(repo);
    const inUse = (await placementsInUse(repo, before.placements, Date.now())).add(placement);
    const [had, has] = [countLive(before, inUse), countLive(change(before), inUse)];
    if (plan.campaigns !== null && has.campaigns > plan.campaigns && has.campaigns > had.campaigns) {
      throw new PlanLimitError('campaigns', plan, `This plan has room for ${plural(plan.campaigns, 'live campaign', 'live campaigns')}. Drafts are unlimited.`);
    }
    if (plan.liveFlows !== null && has.liveFlows > plan.liveFlows && has.liveFlows > had.liveFlows) {
      throw new PlanLimitError('liveFlows', plan, `This plan has room for ${plural(plan.liveFlows, 'live flow', 'live flows')}. Stop one first. Drafts are unlimited.`);
    }
  };
  const replace = (live: Live, config: PlacementConfig): Live => ({
    ...live,
    placements: [...live.placements.filter((p) => p.placement !== config.placement), config],
  });

  const guards: Partial<FlowRepository> = {
    async saveFlow(placement, flow, variantId = flow.variantId, weight, by) {
      const plan = await limits();
      if (plan) {
        if ((await peopleUse(repo, plan.people)).publishingPaused) {
          throw new PlanLimitError(
            'people',
            plan,
            `More than ${plural(plan.people!, 'person', 'people')} opened your flows this month, and last month too. Your live flows keep working, but publishing is paused.`,
          );
        }
        await makeRoom(plan, placement, (live) => {
          const config = live.placements.find((p) => p.placement === placement);
          const old = config?.variants.find((v) => v.id === variantId);
          const next = { ...old, id: variantId, flow, weight: weight ?? publishedShare(config?.variants, variantId) };
          return replace(live, { ...config, placement, variants: [...(config?.variants ?? []).filter((v) => v !== old), next] });
        });
      }
      return repo.saveFlow(placement, flow, variantId, weight, by);
    },

    async setTraffic(placement, traffic) {
      const plan = await limits();
      const config = plan && (await repo.getPlacement(placement));
      if (config) {
        const next = { ...config, variants: applyTraffic(config.variants, traffic) };
        if (!plan.audiences && splitsPlatforms(next) && !splitsPlatforms(config)) {
          throw new PlanLimitError('audiences', plan, 'On this plan, iOS and Android people get the same split.');
        }
        await makeRoom(plan, placement, (live) => replace(live, next));
      }
      return repo.setTraffic(placement, traffic);
    },

    async saveTest(test) {
      const plan = await limits();
      if (plan && isRunning(test)) {
        const old = (await repo.listTests()).find((t) => t.id === test.id);
        const platforms: SplitPlatform[] = ['ios', 'android'];
        if (!plan.audiences && platforms.some((p) => p === test.platform) && !(old && isRunning(old))) {
          throw new PlanLimitError('audiences', plan, 'On this plan, a campaign is for everyone.');
        }
        await makeRoom(plan, test.placement, (live) => ({ ...live, tests: [...live.tests.filter((t) => t.id !== test.id), test] }));
      }
      return repo.saveTest(test);
    },
  };

  return new Proxy(repo, {
    get(target, name) {
      const guard = guards[name as keyof FlowRepository];
      if (guard) return guard;
      const value = Reflect.get(target, name, target) as unknown;
      return typeof value === 'function' ? value.bind(target) : value;
    },
  });
}
