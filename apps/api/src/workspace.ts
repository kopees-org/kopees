import { DEMO_FLOW, type Flow, type SplitPlatform } from '@kopees/core';
import { withFontFiles } from '@kopees/core/fonts';
import {
  createDefaultStudioState,
  type AgentActivityEntry,
  type PlacementSummary,
  type StudioViewState,
  type VariantFunnelSummary,
  type WorkspaceAdapter,
  type WorkspaceSnapshot,
} from '@kopees/mcp';
import { publishEverywhere } from './campaigns.js';
import type { SdkInstallReport } from './sdkHealth.js';
import type { FlowRepository } from './store.js';

export type WorkspaceEvent =
  | {
      type: 'workspace_updated';
      source: 'studio' | 'mcp';
      actor: string;
      summary: string;
      snapshot: WorkspaceSnapshot;
    }
  | {
      /** Someone made another flow current. Sent to every connected client, whichever flow it shows. */
      type: 'flow_opened';
      draftId: string;
      name: string;
      actor: string;
    }
  | {
      type: 'agent_activity';
      entry: AgentActivityEntry;
    }
  | {
      /** An app with the SDK talked to this workspace (Studio's live "Connect app" check). */
      type: 'sdk_heartbeat';
      install: SdkInstallReport;
    };

type WorkspaceListener = (event: WorkspaceEvent) => void;

/** Serializable live-workspace state (persisted by the Cloudflare Durable Object). */
export interface LiveWorkspaceState {
  past: Flow[];
  present: Flow;
  future: Flow[];
  revision: number;
  studioState: StudioViewState;
  activity: AgentActivityEntry[];
}

/** Where a group of edits started (see LiveWorkspaceService.beginCheckpoint). */
export interface WorkspaceCheckpoint {
  readonly past: Flow[];
  readonly present: Flow;
  readonly revision: number;
}

/**
 * Shared live draft workspace coordinating Kopees Studio (browser SSE)
 * and external MCP Agents (Streamable HTTP + Stdio Bridge).
 */
export class LiveWorkspaceService implements WorkspaceAdapter {
  /** This draft's id in the workspace's flow library (set by FlowLibrary). */
  draftId?: string;
  private past: Flow[] = [];
  private present: Flow;
  private future: Flow[] = [];
  private revision = 1;
  private studioState: StudioViewState;
  private activity: AgentActivityEntry[] = [];
  private listeners = new Set<WorkspaceListener>();
  private changeHandler: (() => void) | null = null;
  private slotGuard: ((next: Flow) => Flow | Promise<Flow>) | null = null;

  constructor(
    private readonly repo: FlowRepository,
    initialFlow: Flow = DEMO_FLOW,
    initialState?: LiveWorkspaceState,
  ) {
    if (initialState) {
      this.past = initialState.past;
      this.present = initialState.present;
      this.future = initialState.future;
      this.revision = initialState.revision;
      this.studioState = initialState.studioState;
      this.activity = initialState.activity;
      return;
    }
    this.present = structuredClone(initialFlow);
    this.studioState = createDefaultStudioState(this.present);
  }

  exportState(): LiveWorkspaceState {
    return {
      past: this.past,
      present: this.present,
      future: this.future,
      revision: this.revision,
      studioState: this.studioState,
      activity: this.activity,
    };
  }

  subscribe(listener: WorkspaceListener): () => void {
    this.listeners.add(listener);
    return () => this.unsubscribe(listener);
  }

  unsubscribe(listener: WorkspaceListener): void {
    this.listeners.delete(listener);
  }

  /** Persistence hook: called after every state mutation (not counted as a connected Studio). */
  setChangeHandler(handler: (() => void) | null): void {
    this.changeHandler = handler;
  }

  /** Checks every flow before it becomes the draft (FlowLibrary keeps it off other flows' slots). */
  setSlotGuard(guard: (next: Flow) => Flow | Promise<Flow>): void {
    this.slotGuard = guard;
  }

  /** Gives the draft another variant on its placement, without an undo step. */
  async moveToVariant(variantId: string): Promise<void> {
    this.present = { ...this.present, variantId };
    this.revision += 1;
    const snapshot = await this.getSnapshot();
    this.emit({ type: 'workspace_updated', source: 'mcp', actor: 'kopees', summary: 'Separated this flow from another one', snapshot });
  }

  getSubscriberCount(): number {
    return this.listeners.size;
  }

  /** Sends a live notification to connected Studios without touching the draft or its history. */
  notify(event: Extract<WorkspaceEvent, { type: 'sdk_heartbeat' | 'flow_opened' }>): void {
    for (const listener of this.listeners) {
      try {
        listener(event);
      } catch {
        // Ignore broken subscriber streams; cleanup runs on stream cancel
      }
    }
  }

  private emit(event: WorkspaceEvent): void {
    this.changeHandler?.();
    for (const listener of this.listeners) {
      try {
        listener(event);
      } catch {
        // Ignore broken subscriber streams; cleanup runs on stream cancel
      }
    }
  }

  async getSnapshot(): Promise<WorkspaceSnapshot> {
    return {
      ...(this.draftId ? { draftId: this.draftId } : {}),
      flow: structuredClone(this.present),
      revision: this.revision,
      studioState: structuredClone(this.studioState),
      canUndo: this.past.length > 0,
      canRedo: this.future.length > 0,
      historyDepth: this.past.length,
      activity: [...this.activity],
    };
  }

  /**
   * Sync a change originating from either the Studio UI or an MCP Agent.
   */
  async syncFlow(
    nextFlow: Flow,
    options: {
      source: 'studio' | 'mcp';
      actor?: string;
      summary?: string;
      studioPatch?: Partial<StudioViewState>;
      pushHistory?: boolean;
    },
  ): Promise<WorkspaceSnapshot> {
    const allowed = this.slotGuard?.(nextFlow) ?? nextFlow;
    nextFlow = withFontFiles(allowed instanceof Promise ? await allowed : allowed);
    if (options.pushHistory !== false) {
      this.past = [...this.past.slice(-49), structuredClone(this.present)];
      this.future = [];
    }
    this.present = structuredClone(nextFlow);
    this.revision += 1;

    if (options.studioPatch) {
      this.studioState = { ...this.studioState, ...options.studioPatch };
    }
    // Keep selectedScreenId valid if screens changed
    if (!this.present.screens.some((s) => s.id === this.studioState.selectedScreenId)) {
      const entry =
        this.present.screens.find((s) => s.id === this.present.entryScreenId) ??
        this.present.screens[0];
      if (entry) {
        this.studioState = {
          ...this.studioState,
          selectedScreenId: entry.id,
          selection: entry.blocks[0]
            ? { kind: 'block', blockId: entry.blocks[0].id }
            : { kind: 'frame' },
        };
      }
    }

    const snap = await this.getSnapshot();
    this.emit({
      type: 'workspace_updated',
      source: options.source,
      actor: options.actor ?? options.source,
      summary: options.summary ?? 'Updated flow',
      snapshot: snap,
    });
    return snap;
  }

  async commitFlow(
    nextFlow: Flow,
    meta: { summary: string; actor?: string; studioPatch?: Partial<StudioViewState> },
  ): Promise<WorkspaceSnapshot> {
    return this.syncFlow(nextFlow, {
      source: 'mcp',
      actor: meta.actor ?? 'mcp-agent',
      summary: meta.summary,
      studioPatch: meta.studioPatch,
      pushHistory: true,
    });
  }

  async updateStudioState(
    patch: Partial<StudioViewState>,
    meta?: { summary?: string; actor?: string; source?: 'studio' | 'mcp' },
  ): Promise<WorkspaceSnapshot> {
    this.studioState = { ...this.studioState, ...patch };
    this.revision += 1;
    const snap = await this.getSnapshot();
    this.emit({
      type: 'workspace_updated',
      source: meta?.source ?? 'mcp',
      actor: meta?.actor ?? 'mcp-agent',
      summary: meta?.summary ?? 'Updated Studio view',
      snapshot: snap,
    });
    return snap;
  }

  /**
   * Starts grouping edits into one undo step (an AI agent turn). Pass the result to
   * `endCheckpoint`. Studio edits made while the group is open join the same step.
   */
  beginCheckpoint(): WorkspaceCheckpoint {
    return { past: this.past, present: structuredClone(this.present), revision: this.revision };
  }

  /**
   * Collapses every edit since `checkpoint` into one undo step, so a single undo restores the
   * draft as it was. Returns true when the flow changed.
   */
  endCheckpoint(checkpoint: WorkspaceCheckpoint): boolean {
    if (this.revision === checkpoint.revision) return false;
    const changed = JSON.stringify(this.present) !== JSON.stringify(checkpoint.present);
    this.past = changed ? [...checkpoint.past.slice(-49), checkpoint.present] : checkpoint.past;
    if (changed) this.future = [];
    this.changeHandler?.();
    return changed;
  }

  async undo(actor = 'mcp-agent'): Promise<{ changed: boolean; snapshot: WorkspaceSnapshot }> {
    if (this.past.length === 0) {
      return { changed: false, snapshot: await this.getSnapshot() };
    }
    const previous = (await this.slotGuard?.(this.past[this.past.length - 1]!)) ?? this.past[this.past.length - 1]!;
    this.future = [structuredClone(this.present), ...this.future];
    this.past = this.past.slice(0, -1);
    this.present = previous;
    this.revision += 1;
    const snap = await this.getSnapshot();
    this.emit({
      type: 'workspace_updated',
      source: actor === 'studio' ? 'studio' : 'mcp',
      actor,
      summary: 'Undid last change',
      snapshot: snap,
    });
    return { changed: true, snapshot: snap };
  }

  async redo(actor = 'mcp-agent'): Promise<{ changed: boolean; snapshot: WorkspaceSnapshot }> {
    if (this.future.length === 0) {
      return { changed: false, snapshot: await this.getSnapshot() };
    }
    const next = (await this.slotGuard?.(this.future[0]!)) ?? this.future[0]!;
    this.past = [...this.past, structuredClone(this.present)];
    this.future = this.future.slice(1);
    this.present = next;
    this.revision += 1;
    const snap = await this.getSnapshot();
    this.emit({
      type: 'workspace_updated',
      source: actor === 'studio' ? 'studio' : 'mcp',
      actor,
      summary: 'Redid change',
      snapshot: snap,
    });
    return { changed: true, snapshot: snap };
  }

  /** `actor` is a name the MCP client chose, so it isn't saved as who published. `by` is. */
  async publishOta(flow: Flow, placement: string, actor = 'mcp-agent', by = 'mcp') {
    flow = (await this.slotGuard?.({ ...flow, placement })) ?? flow;
    const config = await publishEverywhere(this.repo, placement, flow, by);
    const saved = config.variants.find((v) => v.id === flow.variantId)?.flow ?? flow;
    this.present = structuredClone(saved);
    this.revision += 1;
    const snap = await this.getSnapshot();
    this.emit({
      type: 'workspace_updated',
      source: actor === 'studio' ? 'studio' : 'mcp',
      actor,
      summary: `Published v${saved.version} OTA to "${placement}"`,
      snapshot: snap,
    });
    return {
      publishedVersion: saved.version,
      placement,
      variantId: saved.variantId,
      updatedAt: saved.updatedAt ?? new Date().toISOString(),
    };
  }

  async getAnalytics(placement: string, platform?: SplitPlatform): Promise<VariantFunnelSummary[]> {
    return this.repo.getFunnel(placement, platform);
  }

  async listPlacements(): Promise<PlacementSummary[]> {
    return (await this.repo.listPlacements()).map((p) => ({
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
    this.activity = [entry, ...this.activity].slice(0, 60);
    this.emit({ type: 'agent_activity', entry });
  }
}
