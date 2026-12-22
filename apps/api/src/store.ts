import {
  DEMO_FLOW,
  SPLIT_PLATFORMS,
  type AnalyticsEvent,
  type Flow,
  type ExperimentVariant,
  type PlacementConfig,
} from '@kopees/core';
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
   * gets everyone if nothing else is live on the placement, and nobody otherwise.
   */
  saveFlow(placement: string, flow: Flow, variantId?: string, weight?: number): Promise<PlacementConfig>;
  /** Replaces a placement's traffic split. Throws TrafficError when the shares don't fit it. */
  setTraffic(placement: string, traffic: TrafficSplit): Promise<PlacementConfig>;
  recordEvents(events: AnalyticsEvent[]): Promise<void>;
  getFunnel(placement: string): Promise<VariantFunnel[]>;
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

/**
 * Clean in-memory repository seeded with DEMO_FLOW.
 * Swap this implementation for Postgres + Cloudflare KV in production
 * without touching any route handler.
 */
export class InMemoryFlowRepository implements FlowRepository {
  protected placements = new Map<string, PlacementConfig>();
  protected events: AnalyticsEvent[] = [];
  protected sdkInstalls = new Map<string, SdkInstall>();

  /** Pass an empty state (`{ placements: [], events: [] }`) for a workspace without the demo flow. */
  constructor(initialState?: FlowRepositoryState) {
    if (initialState) {
      for (const config of initialState.placements) {
        this.placements.set(config.placement, config);
      }
      this.events = [...initialState.events];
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

    const config: PlacementConfig = {
      placement,
      variants: nextVariants,
    };

    this.placements.set(placement, config);
    return config;
  }

  async setTraffic(placement: string, traffic: TrafficSplit): Promise<PlacementConfig> {
    const variants = applyTraffic(this.placements.get(placement)?.variants ?? [], traffic);
    const config: PlacementConfig = { placement, variants };
    this.placements.set(placement, config);
    return config;
  }

  async recordEvents(batch: AnalyticsEvent[]): Promise<void> {
    this.events.push(...batch);
    // Keep bounded in dev memory
    if (this.events.length > 50_000) {
      this.events.splice(0, this.events.length - 50_000);
    }
  }

  async recordSdkHeartbeat(heartbeat: SdkHeartbeat, at: string): Promise<SdkInstall> {
    const install = applyHeartbeat(this.sdkInstalls.get(installKeyOf(heartbeat)), heartbeat, at);
    this.sdkInstalls.set(install.installKey, install);
    return install;
  }

  async listSdkInstalls(): Promise<SdkInstall[]> {
    return [...this.sdkInstalls.values()].map((i) => ({ ...i }));
  }

  async getFunnel(placement: string): Promise<VariantFunnel[]> {
    const config = this.placements.get(placement);
    if (!config) return [];

    const placementEvents = this.events.filter((e) => e.placement === placement);

    return config.variants.map((variant) => {
      const variantEvents = placementEvents.filter((e) => e.variantId === variant.id);
      const startUsers = new Set(
        variantEvents.filter((e) => e.event === 'flow_started').map((e) => e.userId),
      );
      const completedUsers = new Set(
        variantEvents.filter((e) => e.event === 'flow_completed').map((e) => e.userId),
      );

      const starts = startUsers.size;
      const completions = completedUsers.size;

      const steps: FunnelStepMetric[] = variant.flow.screens.map((screen) => {
        const viewers = new Set(
          variantEvents
            .filter((e) => e.event === 'screen_viewed' && e.screenId === screen.id)
            .map((e) => e.userId),
        );
        return {
          screenId: screen.id,
          views: viewers.size,
          conversionFromStart: starts > 0 ? Math.round((viewers.size / starts) * 100) : 0,
        };
      });

      return {
        variantId: variant.id,
        starts,
        completions,
        completionRate: starts > 0 ? Math.round((completions / starts) * 100) : 0,
        steps,
      };
    });
  }
}
