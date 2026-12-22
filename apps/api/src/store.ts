import {
  DEMO_FLOW,
  type AnalyticsEvent,
  type Flow,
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
  recordEvents(events: AnalyticsEvent[]): Promise<void>;
  getFunnel(placement: string): Promise<VariantFunnel[]>;
}

/** The share a publish leaves a variant with when the caller doesn't set one. */
export function publishedShare(variants: ReadonlyArray<{ id: string; weight: number }> = [], variantId: string): number {
  const own = variants.find((v) => v.id === variantId);
  if (own) return own.weight;
  return variants.some((v) => v.weight > 0) ? 0 : 100;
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
    const nextVariant = { id: variantId, weight: weight ?? publishedShare(existing?.variants, variantId), flow: updatedFlow };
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
