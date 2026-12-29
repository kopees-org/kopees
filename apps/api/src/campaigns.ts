/**
 * Campaigns: a placement with a name, and an ordered list of audiences (see FlowTest). People
 * who are in no audience get the placement's own split, which Studio shows as "Everyone else".
 *
 * Apps never see any of this. They get the audiences as a flat, ordered list of rules.
 */
import type { Flow, PlacementConfig } from '@kopees/core';
import { withFontFiles } from '@kopees/core/fonts';
import type { FlowTestReport, FlowTests } from './flowTests.js';
import type { FlowRepository } from './store.js';

/** The name people gave a placement's campaign. */
export interface CampaignName {
  placement: string;
  name: string;
}

/** A variant that shows another variant's flow. */
export interface FlowLink {
  placement: string;
  variantId: string;
  home: { placement: string; variantId: string };
}

export interface CampaignFlow {
  variantId: string;
  name: string;
  /** Shares of the people in no audience, 0 to 100. */
  ios: number;
  android: number;
  /** Everyone on this placement who got the flow, in an audience or not. */
  starts: number;
  completions: number;
}

export interface Campaign extends CampaignName {
  /** Running and paused, in the order apps check them. */
  audiences: FlowTestReport[];
  /** Newest first. */
  ended: FlowTestReport[];
  /** Every flow published on the placement. */
  flows: CampaignFlow[];
  starts: number;
  completions: number;
}

export class CampaignError extends Error {
  constructor(
    message: string,
    readonly status: 400 | 404 | 409,
  ) {
    super(message);
    this.name = 'CampaignError';
  }
}

/** "main_onboarding" → "Main onboarding". */
export function defaultCampaignName(placement: string): string {
  const words = placement.replace(/[_\-.\s]+/g, ' ').trim();
  return words ? words[0]!.toUpperCase() + words.slice(1) : placement;
}

export class Campaigns {
  constructor(
    private readonly repo: FlowRepository,
    private readonly tests: FlowTests,
  ) {}

  async list(): Promise<Campaign[]> {
    const [names, placements, tests] = await Promise.all([this.repo.listCampaignNames(), this.repo.listPlacements(), this.tests.list()]);
    const nameOf = new Map(names.map((n) => [n.placement, n.name]));
    const configs = new Map(placements.map((p) => [p.placement, p]));
    const all = await Promise.all(
      [...new Set([...configs.keys(), ...nameOf.keys()])].map(async (placement): Promise<Campaign> => {
        const config = configs.get(placement);
        const flows = config ? await this.flowsOf(config) : [];
        const own = tests.filter((t) => t.placement === placement);
        return {
          placement,
          name: nameOf.get(placement) ?? defaultCampaignName(placement),
          audiences: own.filter((t) => !t.endedAt),
          ended: own.filter((t) => t.endedAt),
          flows,
          starts: flows.reduce((n, f) => n + f.starts, 0),
          completions: flows.reduce((n, f) => n + f.completions, 0),
        };
      }),
    );
    return all.sort((a, b) => a.name.localeCompare(b.name) || a.placement.localeCompare(b.placement));
  }

  async create({ placement, name }: CampaignName): Promise<Campaign> {
    if (await this.exists(placement)) throw new CampaignError(`“${placement}” already has a campaign`, 409);
    await this.repo.saveCampaignName({ placement, name });
    return this.get(placement);
  }

  async rename(placement: string, name: string): Promise<Campaign> {
    if (!(await this.exists(placement))) throw new CampaignError('Campaign not found', 404);
    await this.repo.saveCampaignName({ placement, name });
    return this.get(placement);
  }

  /** Only while no app can depend on it: nothing was ever published there. */
  async remove(placement: string): Promise<void> {
    if (await this.repo.getPlacement(placement)) throw new CampaignError('This campaign has flows, so it can’t be deleted', 409);
    if (!(await this.exists(placement))) throw new CampaignError('Campaign not found', 404);
    await this.repo.deleteCampaignName(placement);
  }

  private async get(placement: string): Promise<Campaign> {
    return (await this.list()).find((c) => c.placement === placement)!;
  }

  private async exists(placement: string): Promise<boolean> {
    if (await this.repo.getPlacement(placement)) return true;
    return (await this.repo.listCampaignNames()).some((n) => n.placement === placement);
  }

  private async flowsOf(config: PlacementConfig): Promise<CampaignFlow[]> {
    const funnels = new Map((await this.repo.getFunnel(config.placement)).map((f) => [f.variantId, f]));
    return config.variants.map((v) => ({
      variantId: v.id,
      name: v.flow.name,
      ios: v.platformWeights?.ios ?? v.weight,
      android: v.platformWeights?.android ?? v.weight,
      starts: funnels.get(v.id)?.starts ?? 0,
      completions: funnels.get(v.id)?.completions ?? 0,
    }));
  }
}

/**
 * Publishes a flow to its variant, then to every variant linked to it. Shares don't change.
 * If a linked one fails, the error names it. Publishing again is safe.
 */
export async function publishEverywhere(repo: FlowRepository, placement: string, flow: Flow, by?: string): Promise<PlacementConfig> {
  flow = withFontFiles(flow);
  const config = await repo.saveFlow(placement, flow, flow.variantId, undefined, by);
  const links = (await repo.listLinks()).filter((l) => l.home.placement === placement && l.home.variantId === flow.variantId);
  const failed: string[] = [];
  for (const link of links) {
    try {
      await repo.saveFlow(link.placement, flow, link.variantId, undefined, by);
    } catch (err) {
      console.error(`Publishing to ${link.placement} failed`, err);
      failed.push(link.placement);
    }
  }
  if (failed.length > 0) throw new Error(`Published to “${placement}”, but not to ${failed.map((p) => `“${p}”`).join(', ')}. Publish again to finish.`);
  return config;
}
