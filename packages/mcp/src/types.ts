import type { ColorMode, Flow } from '@kopees/core';

export type StudioPage = 'home' | 'templates' | 'studio' | 'mcp' | 'connect';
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
  getAnalytics(placement: string): Promise<VariantFunnelSummary[]>;
  listPlacements(): Promise<PlacementSummary[]>;
  recordActivity(entry: AgentActivityEntry): Promise<void>;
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
