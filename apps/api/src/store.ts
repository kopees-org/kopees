import {
  DEMO_FLOW,
  type AnalyticsEvent,
  type Flow,
  type PlacementConfig,
} from '@kopees/core';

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

export interface FlowRepository {
  getPlacement(placement: string): PlacementConfig | undefined;
  listPlacements(): PlacementConfig[];
  saveFlow(placement: string, flow: Flow, variantId?: string, weight?: number): PlacementConfig;
  recordEvents(events: AnalyticsEvent[]): void;
  getFunnel(placement: string): VariantFunnel[];
}

/**
 * Clean in-memory repository seeded with DEMO_FLOW.
 * Swap this implementation for Postgres + Cloudflare KV in production
 * without touching any route handler.
 */
export class InMemoryFlowRepository implements FlowRepository {
  protected placements = new Map<string, PlacementConfig>();
  protected events: AnalyticsEvent[] = [];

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

  getPlacement(placement: string): PlacementConfig | undefined {
    return this.placements.get(placement);
  }

  listPlacements(): PlacementConfig[] {
    return Array.from(this.placements.values());
  }

  saveFlow(placement: string, flow: Flow, variantId = flow.variantId, weight = 100): PlacementConfig {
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

    const nextVariants = existing
      ? [
          ...existing.variants.filter((v) => v.id !== variantId),
          { id: variantId, weight, flow: updatedFlow },
        ]
      : [{ id: variantId, weight, flow: updatedFlow }];

    const config: PlacementConfig = {
      placement,
      variants: nextVariants,
    };

    this.placements.set(placement, config);
    return config;
  }

  recordEvents(batch: AnalyticsEvent[]): void {
    this.events.push(...batch);
    // Keep bounded in dev memory
    if (this.events.length > 50_000) {
      this.events.splice(0, this.events.length - 50_000);
    }
  }

  getFunnel(placement: string): VariantFunnel[] {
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
