import {
  DEMO_FLOW,
  SPLIT_PLATFORMS,
  type AnalyticsEvent,
  type CampaignRule,
  type Flow,
  type ExperimentVariant,
  type PlacementConfig,
} from '@kopees/core';
import type { CampaignName, FlowLink } from './campaigns.js';
import type { FlowTest } from './flowTests.js';
import { MAX_DAILY_VERSIONS, attributeEvents, buildFunnel, dayOf, type CampaignCount, funnelHits, type DailyCount, type FunnelCount, type FlowVersion, type FunnelPlatform, type PlacementChange } from './funnel.js';
import { MemoryPeopleLedger, type PeopleLedger } from './peopleLedger.js';
import {
  applyHeartbeat,
  installKeyOf,
  type SdkHeartbeat,
  type SdkInstall,
  type SdkInstallStore,
} from './sdkHealth.js';

export interface FunnelStepMetric {
  screenId: string;
  views: number;
  conversionFromStart: number;
}

export interface VariantFunnel {
  variantId: string;
  starts: number;
  completions: number;
  completionRate: number;
  steps: FunnelStepMetric[];
}

/** Serializable repository state (used by the Cloudflare Durable Object to persist/restore). */
export interface FlowRepositoryState {
  placements: PlacementConfig[];
  events: AnalyticsEvent[];
  /** Left out by state saved before counts existed: they're worked out from the events. */
  funnelCounts?: FunnelCount[];
  /** Left out by state saved before daily counts existed. */
  dailyCounts?: DailyCount[];
  campaignCounts?: CampaignCount[];
  changes?: PlacementChange[];
  tests?: FlowTest[];
  campaignNames?: CampaignName[];
  links?: FlowLink[];
}

/** Raw events kept, and people remembered so nobody is counted twice. */
const MAX_EVENTS = 50_000;
/** A person's step can be remembered twice: for the flow, and for the campaign. */
const MAX_COUNTED = 2 * MAX_EVENTS;
/** Changes remembered per workspace. There's at most one per day, flow and kind. */
const MAX_CHANGES = 2000;
/** Published versions kept per flow, so results can show the screens a version had. */
export const KEPT_VERSIONS = 50;

/** Who published a flow's live version, as in `actorOf` (app.ts). */
export interface PublishedBy {
  placement: string;
  variantId: string;
  by: string;
}

export interface DeletedPerson {
  /** Whether anything recent was stored about them. False can mean the id is misspelled. */
  found: boolean;
  /** When copies in the archive are gone too, or null when nothing is left already. */
  pendingUntil: string | null;
}

/**
 * Storage for one workspace's published placements and analytics.
 * Implementations: InMemoryFlowRepository (dev and tests) and SqlFlowRepository
 * (SQLite on Node via DATABASE_PATH, Cloudflare D1 in production). Async so that
 * database-backed implementations fit behind the same interface.
 */
export interface FlowRepository extends SdkInstallStore {
  getPlacement(placement: string): Promise<PlacementConfig | undefined>;
  listPlacements(): Promise<PlacementConfig[]>;
  /**
   * Publishes a new version. Without `weight` the variant keeps its share of users; a new one
   * gets everyone if nothing else is live on the placement, and nobody otherwise. `by` is who
   * published it, as in `actorOf` (app.ts). It never becomes part of the flow, which is public.
   */
  saveFlow(placement: string, flow: Flow, variantId?: string, weight?: number, by?: string): Promise<PlacementConfig>;
  /** Who published each version that's live now. Leaves out the ones where that wasn't saved. */
  listPublishers(): Promise<PublishedBy[]>;
  /** Replaces a placement's traffic split. Throws TrafficError when the shares don't fit it. */
  setTraffic(placement: string, traffic: TrafficSplit): Promise<PlacementConfig>;
  /**
   * Stores events, and counts who reached each step on the platform they came from. They count
   * on the day of `receivedAt` (now, unless they waited in a queue). Returns the events with
   * the campaign each one was credited to.
   */
  recordEvents(events: AnalyticsEvent[], platform?: FunnelPlatform, receivedAt?: number, appVersion?: string): Promise<AnalyticsEvent[]>;
  /**
   * Deletes everything stored about single people: raw events and who reached which step. The
   * totals stay, as they name nobody. Someone who comes back afterwards counts again.
   */
  deleteRawEvents(): Promise<void>;
  /** The same for one person, by the id the app gave them. */
  deletePerson(userId: string): Promise<DeletedPerson>;
  /** Results since a flow was first published, live or not. Without `platform`, for everyone. */
  getFunnel(placement: string, platform?: FunnelPlatform): Promise<VariantFunnel[]>;
  /** Like getFunnel, for the people one campaign gave a flow. */
  getCampaignFunnel(placement: string, campaignId: string): Promise<VariantFunnel[]>;
  /** Every step people reached because one campaign gave them a flow. */
  getCampaignCounts(placement: string, campaignId: string): Promise<CampaignCount[]>;
  /** Replaces the placement's running campaigns, in order. Use FlowTests to change them. */
  setCampaigns(placement: string, campaigns: CampaignRule[]): Promise<PlacementConfig>;
  /** Daily counts of a placement from `from` to `to`, both included (`2026-12-22`). */
  getDaily(placement: string, from: string, to: string): Promise<DailyCount[]>;
  /** The same for every placement at once. */
  getDailyOfAll(from: string, to: string): Promise<DailyCount[]>;
  /** People who opened a published flow in a month (`2026-12`), each counted once. */
  countPeople(month: string): Promise<number>;
  /** When flows were published and splits or audiences changed, on the same days. */
  listChanges(placement: string, from: string, to: string): Promise<PlacementChange[]>;
  /** The versions of a placement's flows, oldest first. Some published on the same day as a newer one can be missing. */
  listVersions(placement: string): Promise<FlowVersion[]>;
  /** A flow as it was published, or undefined when that version wasn't kept. */
  getVersion(placement: string, variantId: string, version: number): Promise<Flow | undefined>;
  /** A/B tests, running and ended. Use FlowTests to start and end them. */
  listTests(): Promise<FlowTest[]>;
  saveTest(test: FlowTest): Promise<void>;
  /** Names of campaigns, including ones with nothing published yet. */
  listCampaignNames(): Promise<CampaignName[]>;
  saveCampaignName(campaign: CampaignName): Promise<void>;
  deleteCampaignName(placement: string): Promise<void>;
  /** Variants that show another variant's flow. Publish with `publishEverywhere` to keep them the same. */
  listLinks(): Promise<FlowLink[]>;
  saveLink(link: FlowLink): Promise<void>;
}

/** Share of users by variant id, in whole percentages that add up to 100. */
export type TrafficShares = Record<string, number>;

/** Who sees which flow on a placement. A platform left out uses `shares`. */
export interface TrafficSplit {
  shares: TrafficShares;
  ios?: TrafficShares;
  android?: TrafficShares;
}

export class TrafficError extends Error {
  constructor(
    message: string,
    readonly status: 400 | 404 = 400,
  ) {
    super(message);
    this.name = 'TrafficError';
  }
}

/** The variants with a new split. Variants a split doesn't mention get no users from it. */
export function applyTraffic(variants: ExperimentVariant[], traffic: TrafficSplit): ExperimentVariant[] {
  if (variants.length === 0) throw new TrafficError('Nothing is published on this placement', 404);
  const known = new Set(variants.map((v) => v.id));
  for (const [name, shares] of Object.entries({ shares: traffic.shares, ios: traffic.ios, android: traffic.android })) {
    if (!shares) continue;
    const unknown = Object.keys(shares).find((id) => !known.has(id));
    if (unknown !== undefined) throw new TrafficError(`"${unknown}" isn't published on this placement (in "${name}")`);
    const values = Object.values(shares);
    if (values.some((n) => !Number.isInteger(n) || n < 0 || n > 100)) {
      throw new TrafficError(`Shares are whole percentages from 0 to 100 (in "${name}")`);
    }
    const total = values.reduce((sum, n) => sum + n, 0);
    if (total !== 100) throw new TrafficError(`Shares must add up to 100, not ${total} (in "${name}")`);
  }
  return variants.map(({ platformWeights: _old, ...variant }) => {
    const own = SPLIT_PLATFORMS.filter((p) => traffic[p]).map((p) => [p, traffic[p]![variant.id] ?? 0]);
    return {
      ...variant,
      weight: traffic.shares[variant.id] ?? 0,
      ...(own.length > 0 ? { platformWeights: Object.fromEntries(own) } : {}),
    };
  });
}

/** True when any split sends this variant users. */
export function reachesUsers(variant: Pick<ExperimentVariant, 'weight' | 'platformWeights'>): boolean {
  return variant.weight > 0 || SPLIT_PLATFORMS.some((p) => (variant.platformWeights?.[p] ?? 0) > 0);
}

/** The share a publish leaves a variant with when the caller doesn't set one. */
export function publishedShare(
  variants: ReadonlyArray<Pick<ExperimentVariant, 'id' | 'weight' | 'platformWeights'>> = [],
  variantId: string,
): number {
  const own = variants.find((v) => v.id === variantId);
  if (own) return own.weight;
  return variants.some(reachesUsers) ? 0 : 100;
}

/** Leaves `campaigns` out when there are none, so such placements read as they always did. */
export function withCampaigns({ campaigns: _old, ...config }: PlacementConfig, campaigns: CampaignRule[]): PlacementConfig {
  return campaigns.length > 0 ? { ...config, campaigns } : config;
}

/** The step everyone reaches once a month, by opening any flow. */
const monthStep = (month: string): string => JSON.stringify(['month', month]);

export interface ChangedCounts {
  counts: FunnelCount[];
  daily: DailyCount[];
  campaigns: CampaignCount[];
}

export function campaignKey(c: Omit<CampaignCount, 'users'>): string {
  // Rows from before flow versions were counted keep their key.
  return JSON.stringify([c.campaignId, c.variantId, c.event, c.screenId, c.platform, ...(c.flowVersion === undefined ? [] : [c.flowVersion])]);
}

export function versionKey(placement: string, variantId: string, version: number): string {
  return JSON.stringify([placement, variantId, version]);
}

function changeKey(c: PlacementChange): string {
  return JSON.stringify([c.placement, c.day, c.kind, c.variantId]);
}

export function dailyKey(c: Omit<DailyCount, 'users'>): string {
  // Rows from before versions were counted keep their key. The flow's is a number, so the two can't be mixed up.
  return JSON.stringify([c.placement, c.day, c.variantId, c.event, c.screenId, c.platform, ...(c.appVersion ? [c.appVersion] : []), ...(c.flowVersion === undefined ? [] : [c.flowVersion])]);
}

/**
 * Clean in-memory repository seeded with DEMO_FLOW.
 * Swap this implementation for Postgres + Cloudflare KV in production
 * without touching any route handler.
 */
export class InMemoryFlowRepository implements FlowRepository {
  protected placements = new Map<string, PlacementConfig>();
  protected events: AnalyticsEvent[] = [];
  private tests = new Map<string, FlowTest>();
  private campaignNames = new Map<string, string>();
  private links = new Map<string, FlowLink>();
  private counts = new Map<string, FunnelCount>();
  private daily = new Map<string, DailyCount>();
  /** The app versions counted on one day, by placement. */
  private versions: { day: string; seen: Map<string, Set<string>> } = { day: '', seen: new Map() };
  private campaignCounts = new Map<string, CampaignCount>();
  private changes = new Map<string, PlacementChange>();
  private flowVersions = new Map<string, Flow>();
  private readonly people: PeopleLedger;
  private readonly keepEvents: boolean;
  protected sdkInstalls = new Map<string, SdkInstall>();

  /** Pass an empty state (`{ placements: [], events: [] }`) for a workspace without the demo flow. */
  constructor(initialState?: FlowRepositoryState, options: { people?: PeopleLedger; keepEvents?: boolean } = {}) {
    this.people = options.people ?? new MemoryPeopleLedger(MAX_COUNTED);
    this.keepEvents = options.keepEvents ?? true;
    if (initialState) {
      for (const config of initialState.placements) {
        this.placements.set(config.placement, config);
      }
      if (this.keepEvents) this.events = [...initialState.events];
      for (const change of initialState.changes ?? []) this.changes.set(changeKey(change), change);
      for (const test of initialState.tests ?? []) this.tests.set(test.id, test);
      for (const { placement, name } of initialState.campaignNames ?? []) this.campaignNames.set(placement, name);
      for (const link of initialState.links ?? []) this.links.set(JSON.stringify([link.placement, link.variantId]), link);
      // Older events don't say which platform they came from.
      this.count(initialState.events, 'other', (e) => dayOf(Math.min(e.timestamp, Date.now())));
      if (initialState.funnelCounts) {
        this.counts = new Map(
          initialState.funnelCounts.map((c) => [JSON.stringify([c.placement, c.variantId, c.event, c.screenId, c.platform]), c]),
        );
      }
      if (initialState.campaignCounts) this.campaignCounts = new Map(initialState.campaignCounts.map((c) => [campaignKey(c), c]));
      if (initialState.dailyCounts) this.daily = new Map(initialState.dailyCounts.map((c) => [dailyKey(c), c]));
      return;
    }
    this.placements.set(DEMO_FLOW.placement, {
      placement: DEMO_FLOW.placement,
      variants: [
        {
          id: DEMO_FLOW.variantId,
          weight: 100,
          flow: {
            ...DEMO_FLOW,
            updatedAt: new Date().toISOString(),
          },
        },
      ],
    });
  }

  exportState(): FlowRepositoryState {
    return {
      placements: Array.from(this.placements.values()),
      events: [...this.events],
      funnelCounts: [...this.counts.values()],
      dailyCounts: [...this.daily.values()],
      campaignCounts: [...this.campaignCounts.values()],
      changes: [...this.changes.values()],
      tests: [...this.tests.values()],
      campaignNames: [...this.campaignNames].map(([placement, name]) => ({ placement, name })),
      links: [...this.links.values()],
    };
  }

  async getPlacement(placement: string): Promise<PlacementConfig | undefined> {
    return this.placements.get(placement);
  }

  async listPlacements(): Promise<PlacementConfig[]> {
    return Array.from(this.placements.values());
  }

  async saveFlow(
    placement: string,
    flow: Flow,
    variantId = flow.variantId,
    weight?: number,
    by?: string,
  ): Promise<PlacementConfig> {
    const existing = this.placements.get(placement);
    const prevVariant = existing?.variants.find((v) => v.id === variantId);
    const nextVersion = (prevVariant?.flow.version ?? 0) + 1;

    const updatedFlow: Flow = {
      ...flow,
      placement,
      variantId,
      version: nextVersion,
      updatedAt: new Date().toISOString(),
    };

    // Keep each variant in its original position: weighted bucketing walks the list in
    // order, so moving a republished variant would silently re-bucket users between A and B.
    const nextVariant = { ...prevVariant, id: variantId, weight: weight ?? publishedShare(existing?.variants, variantId), flow: updatedFlow };
    const nextVariants = !existing
      ? [nextVariant]
      : prevVariant
        ? existing.variants.map((v) => (v.id === variantId ? nextVariant : v))
        : [...existing.variants, nextVariant];

    const config: PlacementConfig = { ...existing, placement, variants: nextVariants };

    this.placements.set(placement, config);
    if (prevVariant) this.keepOlder(prevVariant.flow);
    this.keepVersion(updatedFlow);
    this.noteChange({ placement, kind: 'published', variantId, version: nextVersion, ...(by ? { by } : {}) });
    return config;
  }

  async listPublishers(): Promise<PublishedBy[]> {
    return [...this.changes.values()].flatMap(({ placement, variantId, version, by }) => {
      const live = this.placements.get(placement)?.variants.find((v) => v.id === variantId);
      return by && variantId && live?.flow.version === version ? [{ placement, variantId, by }] : [];
    });
  }

  async setTraffic(placement: string, traffic: TrafficSplit): Promise<PlacementConfig> {
    const existing = this.placements.get(placement);
    const variants = applyTraffic(existing?.variants ?? [], traffic);
    const config: PlacementConfig = { ...existing, placement, variants };
    this.placements.set(placement, config);
    this.noteChange({ placement, kind: 'split' });
    return config;
  }

  async setCampaigns(placement: string, campaigns: CampaignRule[]): Promise<PlacementConfig> {
    const existing = this.placements.get(placement);
    if (!existing) throw new TrafficError('Nothing is published on this placement', 404);
    const config = withCampaigns(existing, campaigns);
    this.placements.set(placement, config);
    this.noteChange({ placement, kind: 'audiences' });
    return config;
  }

  /** The version a publish replaces may be from before versions and changes were kept. */
  private keepOlder(flow: Flow): void {
    this.keepVersion(flow);
    const { placement, variantId, version, updatedAt } = flow;
    const noted = [...this.changes.values()].some((c) => c.placement === placement && c.variantId === variantId && c.version === version);
    if (noted || !updatedAt) return;
    const change: PlacementChange = { placement, kind: 'published', variantId, version, day: updatedAt.slice(0, 10) };
    // A newer one that day was noted already.
    if (!this.changes.has(changeKey(change))) this.changes.set(changeKey(change), change);
  }

  /** For subclasses that save published versions somewhere else. */
  protected keepVersion(flow: Flow): void {
    this.flowVersions.set(versionKey(flow.placement, flow.variantId, flow.version), flow);
    this.flowVersions.delete(versionKey(flow.placement, flow.variantId, flow.version - KEPT_VERSIONS));
  }

  protected async readVersion(placement: string, variantId: string, version: number): Promise<Flow | undefined> {
    return this.flowVersions.get(versionKey(placement, variantId, version));
  }

  async getVersion(placement: string, variantId: string, version: number): Promise<Flow | undefined> {
    const live = this.placements.get(placement)?.variants.find((v) => v.id === variantId)?.flow;
    return live?.version === version ? live : this.readVersion(placement, variantId, version);
  }

  async listVersions(placement: string): Promise<FlowVersion[]> {
    const known = new Map<string, FlowVersion>();
    const add = (v: FlowVersion) => {
      const key = versionKey(placement, v.variantId, v.version);
      if (!known.has(key)) known.set(key, v);
    };
    for (const { placement: on, variantId, version, day } of this.changes.values()) if (on === placement && variantId && version) add({ variantId, version, day });
    // Published before changes were noted.
    for (const { id, flow } of this.placements.get(placement)?.variants ?? []) if (flow.updatedAt) add({ variantId: id, version: flow.version, day: flow.updatedAt.slice(0, 10) });
    return [...known.values()].sort((a, b) => a.version - b.version);
  }

  private noteChange(change: Omit<PlacementChange, 'day'>): void {
    const dated = { ...change, day: dayOf(Date.now()) };
    this.changes.set(changeKey(dated), dated);
    // Maps keep insertion order, so the first entry is the oldest.
    if (this.changes.size > MAX_CHANGES) this.changes.delete(this.changes.keys().next().value!);
  }

  async listChanges(placement: string, from: string, to: string): Promise<PlacementChange[]> {
    return [...this.changes.values()].filter((c) => c.placement === placement && c.day >= from && c.day <= to);
  }

  async recordEvents(batch: AnalyticsEvent[], platform: FunnelPlatform = 'other', receivedAt = Date.now(), appVersion?: string): Promise<AnalyticsEvent[]> {
    const events = await attributeEvents(
      batch,
      this.configsOf(batch),
      platform,
      async (placement) => new Set([...this.tests.values()].filter((t) => t.placement === placement && !t.endedAt).map((t) => t.id)),
    );
    const day = dayOf(receivedAt);
    this.save(() => {
      this.onCounts(this.count(events, platform, () => day, appVersion));
      this.onEvents(events);
    });
    if (!this.keepEvents) return events;
    this.events.push(...events);
    // Keep bounded in dev memory
    if (this.events.length > MAX_EVENTS) {
      this.events.splice(0, this.events.length - MAX_EVENTS);
    }
    return events;
  }

  async deleteRawEvents(): Promise<void> {
    this.save(() => this.people.clear());
    this.events = [];
  }

  async deletePerson(userId: string): Promise<DeletedPerson> {
    let found = false;
    this.save(() => {
      found = this.people.remove(userId);
    });
    const kept = this.events.filter((e) => e.userId !== userId);
    found ||= kept.length < this.events.length;
    this.events = kept;
    return { found, pendingUntil: null };
  }

  /** For subclasses that save to a database: everything in `write` is saved, or none of it. */
  protected save(write: () => void): void {
    write();
  }

  async listTests(): Promise<FlowTest[]> {
    return structuredClone([...this.tests.values()]);
  }

  async saveTest(test: FlowTest): Promise<void> {
    this.tests.set(test.id, structuredClone(test));
  }

  async listCampaignNames(): Promise<CampaignName[]> {
    return [...this.campaignNames].map(([placement, name]) => ({ placement, name }));
  }

  async saveCampaignName({ placement, name }: CampaignName): Promise<void> {
    this.campaignNames.set(placement, name);
  }

  async deleteCampaignName(placement: string): Promise<void> {
    this.campaignNames.delete(placement);
  }

  async listLinks(): Promise<FlowLink[]> {
    return structuredClone([...this.links.values()]);
  }

  async saveLink(link: FlowLink): Promise<void> {
    this.links.set(JSON.stringify([link.placement, link.variantId]), structuredClone(link));
  }

  /** For subclasses that save the counts. */
  protected onCounts(_changed: ChangedCounts): void {}

  /** For subclasses that save the events, as attributed to campaigns. */
  protected onEvents(_events: AnalyticsEvent[]): void {}

  async recordSdkHeartbeat(heartbeat: SdkHeartbeat, at: string): Promise<SdkInstall> {
    const install = applyHeartbeat(this.sdkInstalls.get(installKeyOf(heartbeat)), heartbeat, at);
    this.sdkInstalls.set(install.installKey, install);
    return install;
  }

  async listSdkInstalls(): Promise<SdkInstall[]> {
    return [...this.sdkInstalls.values()].map((i) => ({ ...i }));
  }

  async getFunnel(placement: string, platform?: FunnelPlatform): Promise<VariantFunnel[]> {
    const config = this.placements.get(placement);
    return config ? buildFunnel(config, [...this.counts.values()], platform) : [];
  }

  async getCampaignFunnel(placement: string, campaignId: string): Promise<VariantFunnel[]> {
    const config = this.placements.get(placement);
    return config ? buildFunnel(config, await this.getCampaignCounts(placement, campaignId)) : [];
  }

  async getCampaignCounts(placement: string, campaignId: string): Promise<CampaignCount[]> {
    return [...this.campaignCounts.values()].filter((c) => c.placement === placement && c.campaignId === campaignId);
  }

  async countPeople(month: string): Promise<number> {
    return this.people.count(monthStep(month));
  }

  async getDaily(placement: string, from: string, to: string): Promise<DailyCount[]> {
    return [...this.daily.values()].filter((c) => c.placement === placement && c.day >= from && c.day <= to);
  }

  async getDailyOfAll(from: string, to: string): Promise<DailyCount[]> {
    return [...this.daily.values()].filter((c) => c.day >= from && c.day <= to);
  }

  /** Whether a version still gets its own count that day (see MAX_DAILY_VERSIONS). */
  private takesVersion(placement: string, day: string, appVersion: string): boolean {
    if (this.versions.day !== day) {
      this.versions = { day, seen: new Map() };
      for (const c of this.daily.values()) if (c.day === day && c.appVersion) this.versionsOn(c.placement).add(c.appVersion);
    }
    const seen = this.versionsOn(placement);
    if (seen.size < MAX_DAILY_VERSIONS) seen.add(appVersion);
    return seen.has(appVersion);
  }

  private versionsOn(placement: string): Set<string> {
    const seen = this.versions.seen.get(placement) ?? new Set();
    this.versions.seen.set(placement, seen);
    return seen;
  }

  /** Counts each person once per step. Returns the counts that changed. */
  private count(
    batch: AnalyticsEvent[],
    platform: FunnelPlatform,
    dayFor: (event: { timestamp: number }) => string,
    appVersion?: string,
  ): ChangedCounts {
    const changedCampaigns = new Map<string, CampaignCount>();
    const changed = new Map<string, FunnelCount>();
    const changedDaily = new Map<string, DailyCount>();
    const addDaily = (dated: Omit<DailyCount, 'users'>) => {
      const key = dailyKey(dated);
      const next = { ...dated, users: (this.daily.get(key)?.users ?? 0) + 1 };
      this.daily.set(key, next);
      changedDaily.set(key, next);
    };
    for (const { userId, timestamp, campaignId, timed, flowVersion, ...step } of funnelHits(batch, this.configsOf(batch))) {
      const { placement, variantId, event, screenId } = step;
      if (event === 'flow_started') {
        const day = dayFor({ timestamp });
        this.people.add(monthStep(day.slice(0, 7)), userId, day);
      }
      if (campaignId) {
        if (this.people.add(JSON.stringify(['campaign', campaignId, variantId, event, screenId]), userId, dayFor({ timestamp }))) {
          const own = { ...step, campaignId, platform, flowVersion };
          const key = campaignKey(own);
          const next = { ...own, users: (this.campaignCounts.get(key)?.users ?? 0) + 1 };
          this.campaignCounts.set(key, next);
          changedCampaigns.set(key, next);
        }
      }
      if (!this.people.add(JSON.stringify([placement, variantId, event, screenId]), userId, dayFor({ timestamp }))) continue;
      const key = JSON.stringify([placement, variantId, event, screenId, platform]);
      const next = { ...step, platform, users: (this.counts.get(key)?.users ?? 0) + 1 };
      this.counts.set(key, next);
      changed.set(key, next);
      const day = dayFor({ timestamp });
      const dated = { ...step, platform, day, ...(appVersion && this.takesVersion(placement, day, appVersion) ? { appVersion } : {}), flowVersion };
      addDaily(dated);
      if (timed) addDaily({ ...dated, event: timed.event, screenId: timed.range });
    }
    return { counts: [...changed.values()], daily: [...changedDaily.values()], campaigns: [...changedCampaigns.values()] };
  }

  private configsOf(batch: AnalyticsEvent[]): PlacementConfig[] {
    return [...new Set(batch.map((e) => e.placement))].flatMap((p) => this.placements.get(p) ?? []);
  }
}
