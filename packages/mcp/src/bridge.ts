import type { Flow, SplitPlatform } from '@kopees/core';
import {
  InMemoryWorkspaceAdapter,
  type AgentActivityEntry,
  type CreateDraftInput,
  type FlowDraftSummary,
  type CampaignSummary,
  type FlowLibraryAdapter,
  type TrafficInput,
  type PlacementSummary,
  type StudioViewState,
  type VariantFunnelSummary,
  type WorkspaceAdapter,
  type WorkspaceSnapshot,
} from './engine.js';

export interface HttpBridgeOptions {
  apiUrl: string;
  apiKey?: string;
  timeoutMs?: number;
  /** Work on this flow instead of the workspace's current one. */
  draftId?: string;
}

/**
 * Bridges stdio MCP agents (Claude Desktop, Claude Code, Codex, Antigravity,
 * Cursor, Windsurf) directly to the live Kopees Edge API so every tool call
 * streams instantaneously to Kopees Studio via SSE.
 *
 * Gracefully falls back to an in-memory workspace if the local API server is not running.
 */
export class HttpBridgeWorkspaceAdapter implements WorkspaceAdapter {
  private readonly apiUrl: string;
  private readonly apiKey: string;
  private readonly timeoutMs: number;
  private readonly fallback = new InMemoryWorkspaceAdapter();

  constructor(private readonly options: HttpBridgeOptions) {
    let apiUrl = options.apiUrl;
    while (apiUrl.endsWith('/')) apiUrl = apiUrl.slice(0, -1);
    this.apiUrl = apiUrl;
    this.apiKey = options.apiKey ?? process.env.STUDIO_API_KEY ?? 'dev_studio_key';
    this.timeoutMs = options.timeoutMs ?? 4500;
  }

  /** The workspace's flows. Unlike edits, these need the API: there's no local fallback. */
  readonly library: FlowLibraryAdapter = {
    list: async () => (await this.requireApi<{ drafts: FlowDraftSummary[] }>('/v1/studio/drafts?flows=0')).drafts.map(withoutFlow),
    create: (input: CreateDraftInput) => this.changeDraft('', 'POST', input),
    open: (id, actor) => this.changeDraft(`/${encodeURIComponent(id)}/open`, 'POST', { actor: actor ?? 'mcp-stdio' }),
    setArchived: (id, archived) => this.changeDraft(`/${encodeURIComponent(id)}`, 'PATCH', { archived }),
    setTraffic: async (placement: string, traffic: TrafficInput) => {
      const init = { method: 'PUT', body: JSON.stringify(traffic) };
      await this.requireApi(`/v1/studio/placements/${encodeURIComponent(placement)}/traffic`, init);
    },
    campaigns: {
      list: async () => (await this.requireApi<{ tests: CampaignSummary[] }>('/v1/studio/tests')).tests,
      start: (input) => this.changeCampaign('', 'POST', input),
      setPaused: (id, paused) => this.changeCampaign(`/${encodeURIComponent(id)}/${paused ? 'pause' : 'resume'}`, 'POST', {}),
      setShares: (id, shares) => this.changeCampaign(`/${encodeURIComponent(id)}/shares`, 'PUT', { shares }),
      reorder: async (placement, ids) => {
        const init = { method: 'PUT', body: JSON.stringify({ ids }) };
        await this.requireApi(`/v1/studio/placements/${encodeURIComponent(placement)}/campaign-order`, init);
      },
      end: (id, winner) => this.changeCampaign(`/${encodeURIComponent(id)}/end`, 'POST', { winner }),
    },
    draft: async (draftId) => {
      const adapter = new HttpBridgeWorkspaceAdapter({ ...this.options, draftId });
      await adapter.requireApi('/v1/workspace'); // An unknown flow fails here, before any edit.
      return adapter;
    },
  };

  private async changeDraft(path: string, method: string, body: object): Promise<FlowDraftSummary> {
    const init = { method, body: JSON.stringify(body) };
    return (await this.requireApi<{ draft: FlowDraftSummary }>(`/v1/studio/drafts${path}`, init)).draft;
  }

  private async changeCampaign(path: string, method: string, body: object): Promise<CampaignSummary> {
    const init = { method, body: JSON.stringify(body) };
    return (await this.requireApi<{ test: CampaignSummary }>(`/v1/studio/tests${path}`, init)).test;
  }

  private async requireApi<T>(path: string, init?: RequestInit): Promise<T> {
    const result = await this.request<T>(path, init);
    if (!result) throw new Error(`The Kopees API at ${this.apiUrl} can't be reached`);
    return result;
  }

  private async request<T>(path: string, init?: RequestInit): Promise<T | null> {
    const { draftId } = this.options;
    if (draftId && path.startsWith('/v1/workspace')) path += `?draft=${encodeURIComponent(draftId)}`;
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), this.timeoutMs);
    try {
      const res = await fetch(`${this.apiUrl}${path}`, {
        ...init,
        signal: controller.signal,
        headers: {
          'Content-Type': 'application/json',
          'X-API-Key': this.apiKey,
          ...(init?.headers ?? {}),
        },
      });
      if (!res.ok) {
        const body = (await res.json().catch(() => ({}))) as { error?: string };
        throw new Error(body.error ?? `API HTTP ${res.status}`);
      }
      return (await res.json()) as T;
    } catch (err) {
      // Network/connection failure → fall back gracefully to local in-memory state
      if (err instanceof Error && (err.name === 'AbortError' || /fetch failed|ECONNREFUSED/i.test(err.message))) {
        return null;
      }
      if (err instanceof TypeError) {
        return null;
      }
      throw err;
    } finally {
      clearTimeout(timer);
    }
  }

  async getSnapshot(): Promise<WorkspaceSnapshot> {
    const remote = await this.request<WorkspaceSnapshot>('/v1/workspace');
    return remote ?? this.fallback.getSnapshot();
  }

  async commitFlow(
    nextFlow: Flow,
    meta: { summary: string; actor?: string; studioPatch?: Partial<StudioViewState> },
  ): Promise<WorkspaceSnapshot> {
    const remote = await this.request<WorkspaceSnapshot>('/v1/workspace', {
      method: 'PUT',
      body: JSON.stringify({
        flow: nextFlow,
        summary: meta.summary,
        actor: meta.actor ?? 'mcp-stdio',
        studioState: meta.studioPatch,
        pushHistory: true,
      }),
    });
    return remote ?? this.fallback.commitFlow(nextFlow, meta);
  }

  async updateStudioState(
    patch: Partial<StudioViewState>,
    meta?: { summary?: string; actor?: string },
  ): Promise<WorkspaceSnapshot> {
    const remote = await this.request<WorkspaceSnapshot>('/v1/workspace/studio-state', {
      method: 'POST',
      body: JSON.stringify({
        studioState: patch,
        summary: meta?.summary,
        actor: meta?.actor ?? 'mcp-stdio',
      }),
    });
    return remote ?? this.fallback.updateStudioState(patch, meta);
  }

  async undo(actor?: string): Promise<{ changed: boolean; snapshot: WorkspaceSnapshot }> {
    const remote = await this.request<{ changed: boolean; snapshot: WorkspaceSnapshot }>(
      '/v1/workspace/undo',
      {
        method: 'POST',
        body: JSON.stringify({ actor: actor ?? 'mcp-stdio' }),
      },
    );
    return remote ?? this.fallback.undo(actor);
  }

  async redo(actor?: string): Promise<{ changed: boolean; snapshot: WorkspaceSnapshot }> {
    const remote = await this.request<{ changed: boolean; snapshot: WorkspaceSnapshot }>(
      '/v1/workspace/redo',
      {
        method: 'POST',
        body: JSON.stringify({ actor: actor ?? 'mcp-stdio' }),
      },
    );
    return remote ?? this.fallback.redo(actor);
  }

  async publishOta(flow: Flow, placement: string, actor?: string) {
    const remote = await this.request<{
      placement: { variants: Array<{ id: string; flow: Flow }> };
    }>(`/v1/studio/placements/${encodeURIComponent(placement)}/publish`, {
      method: 'POST',
      body: JSON.stringify(flow),
    });
    if (!remote) {
      return this.fallback.publishOta(flow, placement, actor);
    }
    const published = remote.placement.variants.find((v) => v.id === flow.variantId)?.flow ?? flow;
    return {
      publishedVersion: published.version,
      placement,
      variantId: published.variantId,
      updatedAt: published.updatedAt ?? new Date().toISOString(),
    };
  }

  async getAnalytics(placement: string, platform?: SplitPlatform): Promise<VariantFunnelSummary[]> {
    const remote = await this.request<{ variants: VariantFunnelSummary[] }>(
      `/v1/studio/analytics/${encodeURIComponent(placement)}${platform ? `?platform=${platform}` : ''}`,
    );
    return remote?.variants ?? this.fallback.getAnalytics(placement, platform);
  }

  async listPlacements(): Promise<PlacementSummary[]> {
    const remote = await this.request<{
      placements: Array<{
        placement: string;
        variants: Array<{ id: string; weight: number; flow: Flow }>;
      }>;
    }>('/v1/studio/placements');
    if (!remote) {
      return this.fallback.listPlacements();
    }
    return remote.placements.map((p) => ({
      placement: p.placement,
      variants: p.variants.map((v) => ({
        id: v.id,
        weight: v.weight,
        flowId: v.flow.id,
        name: v.flow.name,
        version: v.flow.version,
        screenCount: v.flow.screens.length,
        updatedAt: v.flow.updatedAt,
      })),
    }));
  }

  async recordActivity(entry: AgentActivityEntry): Promise<void> {
    const remote = await this.request<{ ok: boolean }>('/v1/workspace/activity', {
      method: 'POST',
      body: JSON.stringify(entry),
    });
    if (!remote) {
      await this.fallback.recordActivity(entry);
    }
  }
}

/** The API lists each draft with its whole flow (for Studio's cards); tools only need the summary. */
function withoutFlow(draft: FlowDraftSummary & { flow?: Flow }): FlowDraftSummary {
  const { flow: _flow, ...summary } = draft;
  return summary;
}
