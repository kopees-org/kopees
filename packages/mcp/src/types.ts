import type { ColorMode, Flow, PlatformWeights, SplitPlatform } from '@kopees/core';

export type StudioPage = 'overview' | 'home' | 'templates' | 'studio' | 'mcp' | 'integrations' | 'connect' | 'keys' | 'settings' | 'tests' | 'analytics';
export type CanvasView = 'single' | 'map';
export type StudioAppearance = 'dark' | 'light';
export type InspectorTab = 'design' | 'prototype' | 'theme' | 'code';
export type PreviewPlatform = 'ios' | 'android';

export type SelectionTarget =
  | { kind: 'frame' }
  | { kind: 'header' }
  | { kind: 'cta' }
  | { kind: 'block'; blockId: string };

export interface StudioViewState {
  page: StudioPage;
  canvasView: CanvasView;
  interactive: boolean;
  selectedScreenId: string;
  selection: SelectionTarget;
  inspectorTab: InspectorTab;
  platform: PreviewPlatform;
  deviceId: string;
  studioTheme: StudioAppearance;
  previewColorMode?: ColorMode;
}

export type McpToolCategory =
  | 'flow'
  | 'screens'
  | 'layers'
  | 'theme'
  | 'prototype'
  | 'flowmap'
  | 'studio'
  | 'code';

export type McpToolSafetyLevel = 'read_only' | 'safe_draft_edit' | 'guarded_publish';

export interface AgentActivityEntry {
  id: string;
  timestamp: string;
  tool: string;
  category: McpToolCategory;
  safetyLevel: McpToolSafetyLevel;
  actor: string;
  summary: string;
  ok: boolean;
  durationMs: number;
  error?: string;
}

export interface WorkspaceSnapshot {
  /** Which of the workspace's flows this is (see FlowLibraryAdapter). Absent on single-flow adapters. */
  draftId?: string;
  flow: Flow;
  revision: number;
  studioState: StudioViewState;
  canUndo: boolean;
  canRedo: boolean;
  historyDepth: number;
  activity: AgentActivityEntry[];
}

export interface McpToolExecutionContext {
  actor?: string;
  /** The workspace's flows. Without it, tools work on the adapter's one flow. */
  library?: FlowLibraryAdapter;
  /** The Kopees API's address as phones know it. Pictures of icons come from there. */
  apiUrl?: string;
}

export interface McpToolExecutionResult {
  ok: boolean;
  tool: string;
  summary: string;
  data?: unknown;
  warnings?: string[];
  error?: string;
  revision: number;
  flow?: Flow;
  studioState?: StudioViewState;
  activityEntry?: AgentActivityEntry;
}

export interface FunnelStepSummary {
  screenId: string;
  views: number;
  conversionFromStart: number;
}

export interface VariantFunnelSummary {
  variantId: string;
  starts: number;
  completions: number;
  completionRate: number;
  steps: FunnelStepSummary[];
}

export interface PlacementSummary {
  placement: string;
  variants: Array<{
    id: string;
    weight: number;
    flowId: string;
    name: string;
    version: number;
    screenCount: number;
    updatedAt?: string;
  }>;
}

/**
 * Storage & synchronization interface powering the Kopees MCP engine.
 * Implemented identically for live Edge API + SSE Studio sync, stdio HTTP bridge,
 * browser-local Studio playground, and unit tests.
 */
export interface WorkspaceAdapter {
  getSnapshot(): Promise<WorkspaceSnapshot>;
  commitFlow(
    nextFlow: Flow,
    meta: { summary: string; actor?: string; studioPatch?: Partial<StudioViewState> },
  ): Promise<WorkspaceSnapshot>;
  updateStudioState(
    patch: Partial<StudioViewState>,
    meta?: { summary?: string; actor?: string },
  ): Promise<WorkspaceSnapshot>;
  undo(actor?: string): Promise<{ changed: boolean; snapshot: WorkspaceSnapshot }>;
  redo(actor?: string): Promise<{ changed: boolean; snapshot: WorkspaceSnapshot }>;
  publishOta(
    flow: Flow,
    placement: string,
    actor?: string,
  ): Promise<{ publishedVersion: number; placement: string; variantId: string; updatedAt: string }>;
  /** Results of every flow published on a placement, for everyone or one platform. */
  getAnalytics(placement: string, platform?: SplitPlatform): Promise<VariantFunnelSummary[]>;
  listPlacements(): Promise<PlacementSummary[]>;
  recordActivity(entry: AgentActivityEntry): Promise<void>;
}

/** One flow of a workspace. `draftId` names its draft; it isn't the `id` inside the flow JSON. */
export interface FlowDraftSummary {
  draftId: string;
  name: string;
  placement: string;
  variantId: string;
  screenCount: number;
  /** The flow tools and Studio work on when no draftId is given. */
  current: boolean;
  archived: boolean;
  /** The folder it's kept in on Studio's Flows page, or null. Absent on older servers. */
  folder?: string | null;
  updatedAt: string | null;
  /** The published version and its share of the placement's users, or null if never published. */
  published: PublishedInfo | null;
  /** The draft differs from its published version, or was never published. */
  unpublishedChanges: boolean;
  /** Every placement the flow is published on, its own included. Absent on older servers. */
  uses?: FlowUse[];
}

/** A flow on one placement. */
export interface FlowUse {
  placement: string;
  /** The flow's variantId there. It can differ between placements. */
  variantId: string;
  /** Some people get the flow there: from the placement's split or from a campaign that hasn't ended. */
  live: boolean;
}

export interface PublishedInfo {
  version: number;
  /** Share of users (0 to 100) on platforms without their own split. */
  weight: number;
  /** Shares on iOS or Android, when that platform has its own split. */
  platformWeights?: PlatformWeights;
  updatedAt?: string;
}

/** Share of users by variantId: whole percentages that add up to 100. */
export interface TrafficInput {
  shares: Record<string, number>;
  /** iOS's own split. Left out, iOS uses `shares`. */
  ios?: Record<string, number>;
  /** Android's own split. Left out, Android uses `shares`. */
  android?: Record<string, number>;
}

export interface CreateDraftInput {
  name?: string;
  /** Defaults to the copied flow's placement, or the current flow's. */
  placement?: string;
  /** Start from this flow's draft. */
  copyOf?: string;
  /** Start from this flow. Without `flow` or `copyOf` the new flow is blank. */
  flow?: Flow;
  /** Keep it in this folder. Defaults to the copied flow's folder. */
  folder?: string;
  /** Make it the current flow. */
  open?: boolean;
  actor?: string;
}

/** A campaign with its results. The first variant is the control. */
export interface CampaignSummary {
  id: string;
  name: string;
  placement: string;
  platform: 'all' | 'ios' | 'android';
  goal: { type: 'completed' } | { type: 'screen'; screenId: string };
  variants: Array<{ id: string; name: string; share: number; starts: number; reached: number; rate: number; chance: number | null }>;
  startedAt: string;
  endedAt: string | null;
  /** Absent on A/B tests from before campaigns, which can only be ended. */
  campaign?: true;
  paused: boolean;
  winner: string | null;
  verdict: { status: 'collecting' | 'winner' | 'no_difference'; variantId: string | null };
  neededPerFlow: number;
}

export interface StartCampaignInput {
  name: string;
  placement: string;
  /** Defaults to everyone. */
  platform?: CampaignSummary['platform'];
  /** Defaults to finishing the flow. */
  goal?: CampaignSummary['goal'];
  controlId: string;
  shares: Record<string, number>;
}

/** The workspace's campaigns (A/B tests). Everything but `list` changes what live apps show. */
export interface CampaignsAdapter {
  /** Open ones in the order apps check them, then ended ones. */
  list(): Promise<CampaignSummary[]>;
  start(input: StartCampaignInput): Promise<CampaignSummary>;
  setPaused(id: string, paused: boolean): Promise<CampaignSummary>;
  setShares(id: string, shares: Record<string, number>): Promise<CampaignSummary>;
  /** `ids` are all of the placement's open campaigns. */
  reorder(placement: string, ids: string[]): Promise<void>;
  end(id: string, winner?: string): Promise<CampaignSummary>;
}

/** A workspace's flows, each with its own draft and undo history. */
export interface FlowLibraryAdapter {
  list(): Promise<FlowDraftSummary[]>;
  create(input: CreateDraftInput): Promise<FlowDraftSummary>;
  open(draftId: string, actor?: string): Promise<FlowDraftSummary>;
  setArchived(draftId: string, archived: boolean): Promise<FlowDraftSummary>;
  /** Replaces a placement's split. Changes what live apps show. */
  setTraffic(placement: string, traffic: TrafficInput): Promise<void>;
  /** Absent on libraries without campaigns. */
  campaigns?: CampaignsAdapter;
  /** The adapter for one flow's draft. Rejects when there's no such flow. */
  draft(draftId: string): Promise<WorkspaceAdapter>;
}

export interface McpToolCatalogItem {
  name: string;
  title: string;
  category: McpToolCategory;
  safetyLevel: McpToolSafetyLevel;
  description: string;
  exampleArgs: Record<string, unknown>;
  annotations: {
    readOnlyHint: boolean;
    destructiveHint: boolean;
    idempotentHint: boolean;
    openWorldHint: boolean;
  };
}
