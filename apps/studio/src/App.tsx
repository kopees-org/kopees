import React, { lazy, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { API_REQUIRES_KEY, PUBLIC_API_URL, apiFetch, eventSourceInit, workspaceEventsUrl } from './apiConfig';
import type { FlowDraftSummary, StudioPage } from '@kopees/mcp';
import { EVERYONE_ELSE, publishTargets, type Campaign } from './campaigns';
import { freshName, liveUses } from './homeCards';
import { reasonOf, request } from './request';
import { findUnreadableText } from './unreadableText';
import { PublishPopover, toPlacementSummaries, type PlacementSummary } from './shell/PublishPopover';
import { SharePopover } from './shell/SharePopover';
import { AgentPanel, type AgentTurnHooks } from './agent/AgentPanel';
import { fetchAgentStatus, fetchWorkspaceSnapshot, type AgentStatus } from './agent/agentClient';
import { revertScreenFromTurn } from './agent/screenDiff';
import { AccountMenu } from './AccountMenu';
import { AppSidebar } from './shell/AppSidebar';
import { PAGE_LABELS, PAGE_SHORTCUTS, hrefOf, isNewPlace, isNewStep, isPlainClick, parseRoute, routeParams, type Route } from './shell/route';
import { focusTitleOnArrival } from './shell/PageTitle';
import { CanvasViewBar } from './shell/CanvasViewBar';
import { DeviceFrameHeader } from './shell/DeviceFrameHeader';
import { createDragPositionBus, NUDGE_RUN_IDLE_MS } from './shell/dragSnap';
import { AssetsPanel } from './shell/AssetsPanel';
import { brandBackground, brandBlock } from './brandAssets';
import {
  createSavedColorStyle,
  loadSavedColorStyles,
  saveSavedColorStyles,
  type SavedColorStyle,
} from './shell/colorMath';
import { PanelResizer } from './shell/PanelResizer';
import {
  loadLeftTab,
  loadPanelWidth,
  loadOutputOpen,
  loadShowGrid,
  matchesQuery,
  saveLeftTab,
  savePanelWidth,
  saveOutputOpen,
  saveShowGrid,
  type LeftTab,
  type PanelSide,
} from './shell/panelLayout';
import { CommandPalette } from './shell/CommandPalette';
import { LazyBoundary } from './shell/LazyBoundary';
import { formatShortcut, isTypingTarget, matchShortcut, type Command } from './shell/shortcuts';
import { toChart, type ChartId } from './analytics';
import { toSettingsSection, type SettingsSection } from './settingsSections';
import { ConnectPage, isInstallLive, mergeInstall, type SdkInstallReport } from './ConnectPage';
import {
  COMPLETE_TARGET,
  DEMO_FLOW,
  ELEMENT_OFFSET_X_LIMIT,
  ELEMENT_OFFSET_Y_LIMIT,
  FlowSchema,
  applyScreenDiffToMode,
  clearBlockModeOverride,
  clearScreenModeOverride,
  copyBlockModeOverrides,
  copyScreenModeOverrides,
  deriveOppositeTheme,
  hasBlockModeOverrides,
  hasScreenModeOverrides,
  inferThemeMode,
  resolveFlowTheme,
  resolveScreenForMode,
  updateFlowThemeForMode,
  withFontsOf,
  validateFlowGraph,
  type Block,
  type ColorMode,
  type CtaStyle,
  type ElementLayout,
  type Flow,
  type Screen,
  type StickyNote,
  type Theme,
  type Shape,
  type ShapeKind,
} from '@kopees/core';
import {
  createBlockByKind,
  getBlockDisplayName,
  getPlacementLabel,
  type ElementPlacementPreset,
  type InsertCategory,
} from './elementCatalog';
import { ElementIcon } from './ElementIcons';
import { InsertPanel } from './InsertPanel';
import { createPreviewRunStore } from './previewRun';
import { ShapeIcon } from './ShapeArt';
import { withChange, type ElementChange } from './SelectionBox';
import { ContextMenu, MenuButton, type MenuItem } from './shell/MenuButton';
import { LAYER_MOVES, layerRoom, moveLayer, type LayerMove } from './shell/layerOrder';
import { SHAPE_TOOLS, shapeBlock, shapeLabel } from './shell/shapeTools';
import {
  AddScreenModal,
  createScreenFromTemplate,
  type ScreenTemplateKind,
} from './AddScreenModal';
import type { FlowTemplate } from '@kopees/mcp/templates';
import type {
  AgentActivityEntry,
  McpToolExecutionResult,
  StudioViewState,
  WorkspaceAdapter,
  WorkspaceSnapshot,
} from '@kopees/mcp/engine';
import { ConfirmDeleteModal } from './ConfirmDeleteModal';
import { PublishErrorModal } from './PublishErrorModal';
import {
  DEFAULT_DEVICE_BY_PLATFORM,
  DEVICE_PRESETS,
  getDevicePreset,
  type PreviewPlatform,
} from './devices';
import { activeDraft, draftPath, isOtherDraft, setActiveDraft } from './draftSync';
import { FlowCanvas, type FlowMapEdgeContext } from './FlowCanvas';
import {
  IconBraces,
  IconAlert,
  IconAndroid,
  IconApple,
  IconBranch,
  IconChevronDown,
  IconChevronUp,
  IconCopy,
  IconInsertScreen,
  IconInsertText,
  IconPlay,
  IconPlus,
  IconRedo,
  IconRotate,
  IconTrash,
  IconUndo,
} from './icons';
import { Inspector, type EditModeScope, type InspectorTab } from './Inspector';
import { withFonts } from './flowFonts';
import { PhonePreview, type SelectionTarget } from './PhonePreview';

type CanvasView = 'single' | 'map';
type StudioAppearance = 'dark' | 'light';

interface ToastState {
  kind: 'idle' | 'ok' | 'err' | 'undo' | 'added';
  msg: string;
  /** The flow that was added, to put it in a campaign from here. */
  flow?: { draftId: string; name: string };
}

const DEFAULT_LAYOUT: ElementLayout = {
  horizontalAlign: 'center',
  verticalAlign: 'flow',
  offsetX: 0,
  offsetY: 0,
  widthMode: 'fill',
  paddingX: 0,
  paddingY: 0,
  opacity: 100,
  effect: 'none',
};

const DEFAULT_CTA: CtaStyle = {
  horizontalAlign: 'center',
  offsetX: 0,
  offsetY: 0,
  widthMode: 'fill',
  heightPx: 52,
  opacity: 100,
  effect: 'drop_shadow',
};

function readInitialQuery() {
  const params = new URLSearchParams(window.location.search);
  const platform: PreviewPlatform = params.get('platform') === 'android' ? 'android' : 'ios';
  const deviceParam = params.get('device');
  const validDevice = DEVICE_PRESETS.find((d) => d.id === deviceParam);
  const deviceId = validDevice ? validDevice.id : DEFAULT_DEVICE_BY_PLATFORM[platform];
  const tabParam = params.get('tab');
  const tab: InspectorTab =
    tabParam === 'prototype' || tabParam === 'theme' || tabParam === 'code' ? tabParam : 'design';
  const interactive = params.get('mode') === 'preview';
  const canvasView: CanvasView = params.get('view') === 'map' ? 'map' : 'single';
  const { page, campaign, audience, tab: audienceTab } = parseRoute(window.location.search);
  const studioTheme: StudioAppearance = params.get('ui') === 'light' ? 'light' : 'dark';
  const appearanceParam = params.get('appearance');
  const appearance: ColorMode =
    appearanceParam === 'light' || appearanceParam === 'dark'
      ? appearanceParam
      : inferThemeMode(DEMO_FLOW.theme);
  const screenId = params.get('screen') ?? DEMO_FLOW.entryScreenId;

  return {
    platform,
    deviceId,
    tab,
    interactive,
    canvasView,
    page,
    campaignView: { campaign, audience, tab: audienceTab },
    studioTheme,
    appearance,
    screenId,
    draftId: params.get('flow'),
    settingsSection: toSettingsSection(params.get('section')),
    chart: toChart(params.get('chart')),
  };
}

// Pages most sessions never open load on demand, then are preloaded once the browser is
// idle so switching to them is still instant (docs/DELIVERABLES_AND_ACCEPTANCE.md, 2.4).
const loadOverviewPage = () => import('./OverviewPage');
const OverviewPage = lazy(() => loadOverviewPage().then((m) => ({ default: m.OverviewPage })));
const loadFlowsPage = () => import('./FlowsPage');
const loadTemplatesPage = () => import('./TemplatesPage');
const loadMcpPage = () => import('./McpPage');
const loadOutputPanel = () => import('./FlowOutputPanel');
const FlowOutputPanel = lazy(() => loadOutputPanel().then((m) => ({ default: m.FlowOutputPanel })));
const loadMcpEngine = () => import('@kopees/mcp/engine');
const AnalyticsPage = lazy(() => import('./AnalyticsPage').then((m) => ({ default: m.AnalyticsPage })));
const CampaignsPage = lazy(() => import('./CampaignsPage').then((m) => ({ default: m.CampaignsPage })));
const SettingsPage = lazy(() => import('./SettingsPage').then((m) => ({ default: m.SettingsPage })));
const FlowsPage = lazy(() => loadFlowsPage().then((m) => ({ default: m.FlowsPage })));
const ChooseCampaign = lazy(() => loadFlowsPage().then((m) => ({ default: m.ChooseCampaign })));
const TemplatesPage = lazy(() => loadTemplatesPage().then((m) => ({ default: m.TemplatesPage })));
const McpPage = lazy(() => loadMcpPage().then((m) => ({ default: m.McpPage })));

function preloadLazyPages(): void {
  // A failed preload is retried by React.lazy when the page is opened.
  for (const load of [loadOverviewPage, loadFlowsPage, loadTemplatesPage, loadMcpPage, loadOutputPanel, loadMcpEngine]) load().catch(() => {});
}

export function App() {
  const initial = useMemo(() => readInitialQuery(), []);

  const [history, setHistory] = useState<{ past: Flow[]; present: Flow; future: Flow[] }>({
    past: [],
    present: DEMO_FLOW,
    future: [],
  });
  const flow = history.present;

  const [selectedScreenId, setSelectedScreenId] = useState<string>(() =>
    DEMO_FLOW.screens.some((s) => s.id === initial.screenId)
      ? initial.screenId
      : DEMO_FLOW.entryScreenId,
  );
  const [selection, setSelection] = useState<SelectionTarget>(() => {
    const first =
      DEMO_FLOW.screens.find((s) => s.id === initial.screenId) ?? DEMO_FLOW.screens[0]!;
    return first.blocks[0] ? { kind: 'block', blockId: first.blocks[0].id } : { kind: 'frame' };
  });

  const [interactive, setInteractive] = useState<boolean>(initial.interactive);
  const [page, setPage] = useState<StudioPage>(initial.page);
  const [canvasView, setCanvasView] = useState<CanvasView>(initial.canvasView);
  const [studioTheme, setStudioTheme] = useState<StudioAppearance>(initial.studioTheme);
  const [previewColorMode, setPreviewColorMode] = useState<ColorMode>(initial.appearance);
  const [editModeScope, setEditModeScope] = useState<EditModeScope>('both');
  const [tab, setTab] = useState<InspectorTab>(initial.tab);
  const [platform, setPlatform] = useState<PreviewPlatform>(initial.platform);
  const [deviceId, setDeviceId] = useState<string>(initial.deviceId);
  const [zoom, setZoom] = useState<number>(0.64);
  const [paletteOpen, setPaletteOpen] = useState<boolean>(false);
  const [panelsHidden, setPanelsHidden] = useState<boolean>(false);
  // Left panel tabs and side panel widths, remembered per browser (DESIGN.md → Studio UX v2).
  const [leftTab, setLeftTabState] = useState<LeftTab>(loadLeftTab);
  const [showGrid, setShowGrid] = useState<boolean>(loadShowGrid);
  const [outputOpen, setOutputOpenState] = useState<boolean>(loadOutputOpen);
  const setOutputOpen = (open: boolean) => {
    setOutputOpenState(open);
    saveOutputOpen(open);
  };
  const previewRunRef = useRef(createPreviewRunStore());
  const [leftQuery, setLeftQuery] = useState<string>('');
  const [savedColorStyles, setSavedColorStyles] = useState<SavedColorStyle[]>(loadSavedColorStyles);
  const handleSaveColorStyle = useCallback((name: string, color: string) => {
    const created = createSavedColorStyle(name, color);
    if (!created) return;
    setSavedColorStyles((prev) => {
      const next = [...prev, created];
      saveSavedColorStyles(next);
      return next;
    });
    setToast({ kind: 'ok', msg: `Saved color style “${created.name}” (${created.color}).` });
  }, []);
  const handleDeleteColorStyle = useCallback((id: string) => {
    setSavedColorStyles((prev) => {
      const next = prev.filter((s) => s.id !== id);
      saveSavedColorStyles(next);
      return next;
    });
  }, []);
  const [panelWidths, setPanelWidths] = useState<Record<PanelSide, number>>(() => ({
    left: loadPanelWidth('left'),
    right: loadPanelWidth('right'),
  }));
  const workspaceRef = useRef<HTMLElement>(null);
  const setLeftTab = (tab: LeftTab) => {
    setLeftTabState(tab);
    saveLeftTab(tab);
  };
  const commitPanelWidth = (side: PanelSide, width: number) => {
    setPanelWidths((w) => ({ ...w, [side]: width }));
    savePanelWidth(side, width);
  };
  const [resetSignal, setResetSignal] = useState<number>(0);
  const [animationReplayKey, setAnimationReplayKey] = useState<number>(0);
  const [playRequest, setPlayRequest] = useState<{ id: string; run: number }>();
  const singleStageRef = useRef<HTMLDivElement>(null);

  // Mouse wheel / trackpad pinch zoom on Single Device stage
  // Fetch the on-demand pages in the background after the editor has painted.
  useEffect(() => {
    const idle = window.requestIdleCallback ?? ((cb: () => void) => window.setTimeout(cb, 1500));
    const cancel = window.cancelIdleCallback ?? window.clearTimeout;
    const handle = idle(preloadLazyPages);
    return () => cancel(handle);
  }, []);

  useEffect(() => {
    if (canvasView !== 'single') return;
    const el = singleStageRef.current;
    if (!el) return;
    const onWheel = (e: WheelEvent) => {
      if (!e.ctrlKey && !e.metaKey) return;
      e.preventDefault();
      setZoom((prev) => {
        const delta = e.deltaY < 0 ? 0.05 : -0.05;
        return Math.max(0.4, Math.min(1.15, Number((prev + delta).toFixed(2))));
      });
    };
    el.addEventListener('wheel', onWheel, { passive: false });
    return () => el.removeEventListener('wheel', onWheel);
  }, [canvasView]);

  const [addScreenModalOpen, setAddScreenModalOpen] = useState<boolean>(false);
  const [pendingInsertEdge, setPendingInsertEdge] = useState<FlowMapEdgeContext | null>(null);
  /** Read out by screen readers. */
  const [added, setAdded] = useState('');
  const [insertOpen, setInsertOpen] = useState<boolean>(false);
  const [insertCategory, setInsertCategory] = useState<InsertCategory>('Shapes');
  /** The shape tool that's on, and the last one used. */
  const [shapeTool, setShapeTool] = useState<ShapeKind | null>(null);
  const [lastShape, setLastShape] = useState<ShapeKind>('rectangle');
  const [elementMenu, setElementMenu] = useState<{ blockId: string; x: number; y: number } | null>(null);
  const [insertPlacement, setInsertPlacement] =
    useState<ElementPlacementPreset>('body_flow');
  const [pendingDelete, setPendingDelete] = useState<Screen | null>(null);
  const [publishErrorOpen, setPublishErrorOpen] = useState<boolean>(false);
  const [isDirty, setIsDirty] = useState<boolean>(false);
  const [publishing, setPublishing] = useState<boolean>(false);
  // What's live per placement, for the Publish popover (GET /v1/studio/placements).
  const [placements, setPlacements] = useState<PlacementSummary[] | null>(null);
  /** Which campaigns each flow is in, for the top bar and the Publish popover. */
  const [library, setLibrary] = useState<{ campaigns: Campaign[]; drafts: FlowDraftSummary[] } | 'error' | null>(null);
  const refreshPlacements = useCallback(() => {
    void apiFetch('/v1/studio/placements')
      .then(async (res) => {
        if (!res.ok) return setPlacements((prev) => prev ?? []);
        setPlacements(toPlacementSummaries(await res.json()));
      })
      .catch(() => setPlacements((prev) => prev ?? []));
    Promise.all([request('/v1/studio/campaigns', 'GET'), request('/v1/studio/drafts', 'GET')])
      .then(([campaigns, drafts]) =>
        setLibrary({ campaigns: (campaigns as { campaigns: Campaign[] }).campaigns, drafts: (drafts as { drafts: FlowDraftSummary[] }).drafts }),
      )
      .catch(() => setLibrary((prev) => prev ?? 'error'));
  }, []);
  const [toast, setToast] = useState<ToastState>({ kind: 'idle', msg: '' });
  const [mcpLiveConnected, setMcpLiveConnected] = useState<boolean>(false);
  // Studio AI agent: the tab shows only when the server has an AI key (GET /v1/agent/status).
  const [agentStatus, setAgentStatus] = useState<AgentStatus | null>(null);
  const [agentOpen, setAgentOpen] = useState<boolean>(false);
  const [settingsSection, setSettingsSection] = useState<SettingsSection>(initial.settingsSection);
  const [chart, setChart] = useState<ChartId>(initial.chart);
  /** A flow someone picked in Flows to add to the campaign that opens next. */
  const [addingDraft, setAddingDraft] = useState<string | null>(null);
  /** The new flow whose “Add to a campaign” window is open. */
  const [choosingFor, setChoosingFor] = useState<{ draftId: string; name: string } | null>(null);
  const [campaignView, setCampaignView] = useState<Pick<Route, 'campaign' | 'audience' | 'tab'>>(initial.campaignView);
  const [sdkInstalls, setSdkInstalls] = useState<SdkInstallReport[]>([]);
  const [sdkStatusLoaded, setSdkStatusLoaded] = useState(false);
  const [sdkClock, setSdkClock] = useState(() => Date.now());

  // Live SDK status (Connect app page and the nav dot). Heartbeats stream in over SSE.
  const refreshSdkStatus = useCallback(() => {
    void apiFetch('/v1/studio/sdk-status')
      .then(async (res) => {
        if (!res.ok) return;
        const body = (await res.json()) as { installs: SdkInstallReport[] };
        setSdkInstalls(body.installs);
      })
      .catch(() => {
        // Offline or no key yet: the page shows the empty state.
      })
      .finally(() => setSdkStatusLoaded(true));
  }, []);

  useEffect(() => {
    if (page === 'connect' || page === 'settings') refreshSdkStatus();
  }, [page, refreshSdkStatus]);

  // Keeps the nav dot honest when an app goes quiet (live = seen in the last 2 minutes).
  useEffect(() => {
    if (sdkInstalls.length === 0) return;
    const timer = window.setInterval(() => setSdkClock(Date.now()), 15_000);
    return () => window.clearInterval(timer);
  }, [sdkInstalls.length]);
  const sdkLive = sdkInstalls.some((i) => isInstallLive(i, sdkClock));
  const [mcpActivity, setMcpActivity] = useState<AgentActivityEntry[]>([]);

  const suppressOutboundRef = useRef<boolean>(false);
  /** The draft this Studio streams. Null until the server says which flow is current. */
  const [draftId, setDraftId] = useState<string | null>(initial.draftId);
  /** The flow as it came from the server: nothing to send back until it's edited. */
  const syncedFlowRef = useRef<Flow | null>(null);
  /** Sends the edit that's waiting for the debounce, if there is one. */
  const pendingSyncRef = useRef<(() => Promise<void>) | null>(null);
  const flushDraft = useCallback(async () => pendingSyncRef.current?.(), []);
  const suppressTimerRef = useRef<number | null>(null);
  const agentTurnActiveRef = useRef<boolean>(false);
  const lastRemoteRevisionRef = useRef<number>(0);
  const suppressOutbound = useCallback((ms = 450) => {
    suppressOutboundRef.current = true;
    if (suppressTimerRef.current !== null) window.clearTimeout(suppressTimerRef.current);
    suppressTimerRef.current = window.setTimeout(() => {
      suppressOutboundRef.current = false;
      suppressTimerRef.current = null;
    }, ms);
  }, []);
  const openDraftRef = useRef<(id: string, announce?: boolean) => Promise<boolean>>(async () => false);
  const flowRef = useRef<Flow>(flow);
  flowRef.current = flow;
  const historyRef = useRef(history);
  historyRef.current = history;
  const studioStateRef = useRef<StudioViewState>({
    page,
    canvasView,
    interactive,
    selectedScreenId,
    selection,
    inspectorTab: tab,
    platform,
    deviceId,
    studioTheme,
    previewColorMode,
  });
  studioStateRef.current = {
    page,
    canvasView,
    interactive,
    selectedScreenId,
    selection,
    inspectorTab: tab,
    platform,
    deviceId,
    studioTheme,
    previewColorMode,
  };
  const activityRef = useRef<AgentActivityEntry[]>(mcpActivity);
  activityRef.current = mcpActivity;

  const device = useMemo(() => getDevicePreset(deviceId), [deviceId]);
  const platformDevices = useMemo(
    () => DEVICE_PRESETS.filter((d) => d.platform === platform),
    [platform],
  );
  const validation = useMemo(() => FlowSchema.safeParse(flow), [flow]);
  const graphIssues = useMemo(() => validateFlowGraph(flow), [flow]);
  const unreadable = useMemo(() => findUnreadableText(flow), [flow]);
  const schemaErrors = useMemo(
    () =>
      validation.success
        ? []
        : validation.error.issues.map(
            (i) => `${i.path.length ? `${i.path.join('.')}: ` : ''}${i.message}`,
          ),
    [validation],
  );
  const isFlowPublishable = validation.success && graphIssues.length === 0;
  const totalPublishIssues = graphIssues.length + schemaErrors.length;

  const selectedScreen = useMemo(
    () => flow.screens.find((s) => s.id === selectedScreenId) ?? flow.screens[0]!,
    [flow, selectedScreenId],
  );

  const dragPositionBusRef = useRef(createDragPositionBus());
  const nudgeRunRef = useRef<{ key: string; timer: number | null } | null>(null);

  const clearNudgeRun = useCallback(() => {
    if (nudgeRunRef.current?.timer !== null && nudgeRunRef.current?.timer !== undefined) {
      window.clearTimeout(nudgeRunRef.current.timer);
    }
    nudgeRunRef.current = null;
  }, []);

  const commitFlow = useCallback((updater: (prev: Flow) => Flow) => {
    clearNudgeRun();
    setHistory((h) => ({
      past: [...h.past.slice(-49), h.present],
      present: withFonts(updater(h.present)),
      future: [],
    }));
    setIsDirty(true);
  }, [clearNudgeRun]);

  const pushHistorySnapshot = useCallback(() => {
    setHistory((h) => ({
      past: [...h.past.slice(-49), h.present],
      present: h.present,
      future: [],
    }));
  }, []);

  /** Smooth drag update without flooding undo history on every pointer move */
  const updateFlowLive = useCallback((updater: (prev: Flow) => Flow) => {
    setHistory((h) => ({
      ...h,
      present: updater(h.present),
    }));
    setIsDirty(true);
  }, []);

  const refreshAgentStatus = useCallback(() => {
    void fetchAgentStatus().then((status) => setAgentStatus(status?.enabled ? status : null));
  }, []);

  // Asks again whenever the live connection comes up (a key may have just been entered).
  useEffect(() => {
    refreshAgentStatus();
  }, [mcpLiveConnected, refreshAgentStatus]);

  /**
   * An agent turn's edits stream in-band over /v1/agent/chat (so they never depend solely on
   * EventSource), collapse into one Studio undo step, and support per-screen or full revert.
   */
  const agentTurnHooks = useMemo<AgentTurnHooks<{ before: Flow; pastBefore: Flow[] }>>(
    () => ({
      beginTurn: async () => {
        agentTurnActiveRef.current = true;
        const h = historyRef.current;
        const before = structuredClone(h.present);
        // The agent reads the server's draft: send the latest canvas edits first.
        try {
          const res = await apiFetch(draftPath('/v1/workspace', activeDraft()), {
            method: 'PUT',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              flow: before,
              source: 'studio',
              actor: 'studio',
              summary: 'Studio canvas edit',
              studioState: studioStateRef.current,
              pushHistory: false,
            }),
          });
          if (res.ok) {
            const snap = (await res.json()) as { revision?: number };
            if (typeof snap.revision === 'number') {
              lastRemoteRevisionRef.current = Math.max(lastRemoteRevisionRef.current, snap.revision);
            }
          }
        } catch {
          // Offline or API hiccup: chat will report an error if unreachable.
        }
        return { before, pastBefore: h.past };
      },
      applyFlow: (nextFlow, revision) => {
        if (revision < lastRemoteRevisionRef.current) return;
        lastRemoteRevisionRef.current = revision;
        suppressOutbound(500);
        flowRef.current = nextFlow;
        setHistory((h) => ({ ...h, present: nextFlow }));
        setIsDirty(true);
        // Only change selection if the screen currently open was deleted.
        if (!nextFlow.screens.some((s) => s.id === studioStateRef.current.selectedScreenId)) {
          const fallback = nextFlow.screens.find((s) => s.id === nextFlow.entryScreenId) ?? nextFlow.screens[0];
          if (fallback) {
            setSelectedScreenId(fallback.id);
            setSelection(fallback.blocks[0] ? { kind: 'block', blockId: fallback.blocks[0].id } : { kind: 'frame' });
          }
        }
      },
      endTurn: async (token, changed, finalFlow, revision) => {
        try {
          if (!changed) return null;
          let resolvedFlow = finalFlow;
          // Fallback: if the server didn't include the final flow in `done`, fetch it explicitly.
          if (!resolvedFlow) {
            const snap = await fetchWorkspaceSnapshot();
            if (snap?.flow) {
              resolvedFlow = snap.flow;
              if (snap.revision > lastRemoteRevisionRef.current) {
                lastRemoteRevisionRef.current = snap.revision;
              }
            }
          }
          const after = resolvedFlow ?? historyRef.current.present;
          if (typeof revision === 'number' && revision > lastRemoteRevisionRef.current) {
            lastRemoteRevisionRef.current = revision;
          }
          suppressOutbound(500);
          flowRef.current = after;
          setHistory({
            past: [...token.pastBefore.slice(-49), token.before],
            present: after,
            future: [],
          });
          setIsDirty(true);
          if (!after.screens.some((s) => s.id === studioStateRef.current.selectedScreenId)) {
            const fallback = after.screens.find((s) => s.id === after.entryScreenId) ?? after.screens[0];
            if (fallback) {
              setSelectedScreenId(fallback.id);
              setSelection(fallback.blocks[0] ? { kind: 'block', blockId: fallback.blocks[0].id } : { kind: 'frame' });
            }
          }
          return { before: token.before, after };
        } finally {
          agentTurnActiveRef.current = false;
        }
      },
      revertTurn: (token) => commitFlow(() => token.before),
      revertScreen: (token, screenId) => {
        const current = flowRef.current;
        const next = revertScreenFromTurn(current, token.before, screenId);
        if (next === current) return false;
        flowRef.current = next;
        commitFlow(() => next);
        if (!next.screens.some((s) => s.id === studioStateRef.current.selectedScreenId)) {
          const fallback = next.screens.find((s) => s.id === next.entryScreenId) ?? next.screens[0];
          if (fallback) {
            setSelectedScreenId(fallback.id);
            setSelection(fallback.blocks[0] ? { kind: 'block', blockId: fallback.blocks[0].id } : { kind: 'frame' });
          }
        }
        return true;
      },
    }),
    [commitFlow, suppressOutbound],
  );

  const undo = useCallback(() => {
    clearNudgeRun();
    setHistory((h) => {
      if (h.past.length === 0) return h;
      const previous = h.past[h.past.length - 1]!;
      return {
        past: h.past.slice(0, -1),
        present: previous,
        future: [h.present, ...h.future],
      };
    });
  }, [clearNudgeRun]);

  const redo = useCallback(() => {
    clearNudgeRun();
    setHistory((h) => {
      if (h.future.length === 0) return h;
      const next = h.future[0]!;
      return {
        past: [...h.past, h.present],
        present: next,
        future: h.future.slice(1),
      };
    });
  }, [clearNudgeRun]);

  const applyRemoteStudioPatch = useCallback(
    (patch: Partial<StudioViewState>, targetFlow: Flow, allowPageSwitch = false) => {
      if (allowPageSwitch && patch.page) setPage(patch.page);
      if (patch.canvasView) setCanvasView(patch.canvasView);
      if (patch.interactive !== undefined) setInteractive(patch.interactive);
      if (patch.inspectorTab) setTab(patch.inspectorTab);
      if (patch.platform) setPlatform(patch.platform);
      if (patch.deviceId && DEVICE_PRESETS.some((d) => d.id === patch.deviceId)) {
        setDeviceId(patch.deviceId);
      }
      if (patch.studioTheme) setStudioTheme(patch.studioTheme);
      if (patch.previewColorMode) setPreviewColorMode(patch.previewColorMode);
      if (patch.selectedScreenId && targetFlow.screens.some((s) => s.id === patch.selectedScreenId)) {
        setSelectedScreenId(patch.selectedScreenId);
      }
      if (patch.selection) {
        setSelection(patch.selection);
      }
    },
    [],
  );

  // Live SSE Bridge to Edge API / MCP Server (auto-syncs external agent edits into Studio!)
  useEffect(() => {
    if (typeof EventSource === 'undefined') return;
    const eventsUrl = workspaceEventsUrl(draftId);
    if (!eventsUrl) return; // Hosted API and no key entered: Studio keeps working offline.
    const es = new EventSource(eventsUrl, eventSourceInit());

    es.addEventListener('workspace_snapshot', (ev) => {
      setMcpLiveConnected(true);
      try {
        const snap = JSON.parse((ev as MessageEvent<string>).data) as WorkspaceSnapshot;
        if (snap.activity) setMcpActivity(snap.activity);
        if (agentTurnActiveRef.current) return;
        // Another flow was opened while this Studio was disconnected: show it with a fresh history.
        const switched = isOtherDraft(activeDraft(), snap.draftId);
        if (switched) lastRemoteRevisionRef.current = 0;
        setActiveDraft(snap.draftId ?? null);
        // From here on this Studio stays on its flow, whatever others open.
        setDraftId(snap.draftId ?? null);
        // Only adopt remote snapshot on connect/reconnect if server has a newer revision.
        if ((switched || snap.revision > 1) && snap.revision > lastRemoteRevisionRef.current && snap.flow) {
          lastRemoteRevisionRef.current = snap.revision;
          suppressOutbound(450);
          setHistory((h) => (switched ? { past: [], present: snap.flow, future: [] } : { ...h, present: snap.flow }));
          if (snap.studioState?.selectedScreenId) {
            setSelectedScreenId(snap.studioState.selectedScreenId);
          }
        }
      } catch {
        // Ignore malformed SSE event
      }
    });

    es.addEventListener('workspace_updated', (ev) => {
      try {
        const payload = JSON.parse((ev as MessageEvent<string>).data) as {
          source: 'studio' | 'mcp';
          actor: string;
          summary: string;
          snapshot: WorkspaceSnapshot;
        };
        if (payload.source !== 'mcp' || !payload.snapshot?.flow) return;
        if (payload.snapshot.activity) {
          setMcpActivity(payload.snapshot.activity);
        }
        // Studio agent edits arrive in-band on /v1/agent/chat; skip duplicate/stale SSE frames.
        if (agentTurnActiveRef.current && payload.actor === 'studio-agent') return;
        if (isOtherDraft(activeDraft(), payload.snapshot.draftId)) return;
        if (payload.snapshot.revision <= lastRemoteRevisionRef.current) return;
        lastRemoteRevisionRef.current = payload.snapshot.revision;
        suppressOutbound(450);
        setHistory((h) => ({
          past: [...h.past.slice(-49), h.present],
          present: payload.snapshot.flow,
          future: [],
        }));
        applyRemoteStudioPatch(
          payload.snapshot.studioState ?? {},
          payload.snapshot.flow,
          payload.summary.startsWith('Updated Studio view'),
        );
        setIsDirty(true);
        // The Agent tab shows its own steps; other MCP clients get a toast.
        if (payload.actor !== 'studio-agent') {
          setToast({
            kind: 'undo',
            msg: `MCP (${payload.actor}): ${payload.summary}`,
          });
        }
      } catch {
        // Ignore malformed SSE event
      }
    });

    // An AI tool opened another flow: show it. When a person did, their Studio moves, not this one.
    es.addEventListener('flow_opened', (ev) => {
      try {
        const opened = JSON.parse((ev as MessageEvent<string>).data) as { draftId: string; name: string; actor: string };
        if (opened.actor === 'studio' || opened.draftId === activeDraft()) return;
        void openDraftRef.current(opened.draftId, false).then((ok) => {
          if (ok) setToast({ kind: 'ok', msg: `MCP (${opened.actor}) opened “${opened.name}”` });
        });
      } catch {
        // Ignore malformed SSE event
      }
    });

    es.addEventListener('agent_activity', (ev) => {
      try {
        const payload = JSON.parse((ev as MessageEvent<string>).data) as {
          entry: AgentActivityEntry;
        };
        if (payload.entry) {
          setMcpActivity((prev) => [payload.entry, ...prev.filter((e) => e.id !== payload.entry.id)].slice(0, 60));
        }
      } catch {
        // Ignore malformed SSE event
      }
    });

    es.addEventListener('sdk_heartbeat', (ev) => {
      try {
        const payload = JSON.parse((ev as MessageEvent<string>).data) as { install?: SdkInstallReport };
        if (payload.install) {
          const install = payload.install;
          setSdkInstalls((prev) => mergeInstall(prev, install));
          setSdkClock(Date.now());
        }
      } catch {
        // Ignore malformed SSE event
      }
    });

    es.onerror = () => {
      setMcpLiveConnected(false);
      // Refused, not just offline: the flow in the link isn't in this workspace. Show the current one.
      if (es.readyState === EventSource.CLOSED && draftId) setDraftId(null);
    };

    return () => {
      es.close();
      if (suppressTimerRef.current !== null) {
        window.clearTimeout(suppressTimerRef.current);
        suppressTimerRef.current = null;
      }
    };
  }, [applyRemoteStudioPatch, suppressOutbound, draftId]);

  // Debounced outbound Studio → Edge API workspace sync so external agents see latest edits.
  // Never fires while an AI agent turn is active (otherwise stale canvas state could clobber it).
  useEffect(() => {
    if (!mcpLiveConnected || suppressOutboundRef.current || agentTurnActiveRef.current) return;
    if (flow === syncedFlowRef.current) return;
    const target = activeDraft();
    const send = async () => {
      window.clearTimeout(timer);
      pendingSyncRef.current = null;
      if (suppressOutboundRef.current || agentTurnActiveRef.current) return;
      await apiFetch(draftPath('/v1/workspace', target), {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          flow,
          source: 'studio',
          actor: 'studio',
          summary: 'Studio canvas edit',
          studioState: studioStateRef.current,
          pushHistory: false,
        }),
      })
        .then(async (res) => {
          if (!res.ok) return;
          const snap = (await res.json()) as { revision?: number; flow?: Flow };
          if (typeof snap.revision !== 'number' || activeDraft() !== target) return;
          lastRemoteRevisionRef.current = Math.max(lastRemoteRevisionRef.current, snap.revision);
          // The server keeps each flow in its own slot, so it can answer with another one.
          const saved = snap.flow;
          if (saved && (saved.variantId !== flow.variantId || saved.placement !== flow.placement)) {
            const { placement, variantId } = saved;
            setHistory((h) => ({ ...h, present: { ...h.present, placement, variantId } }));
          }
        })
        .catch(() => {
          // API may have stopped; SSE error handler updates status
        });
    };
    const timer = window.setTimeout(() => void send(), 320);
    pendingSyncRef.current = send;
    return () => {
      window.clearTimeout(timer);
      pendingSyncRef.current = null;
    };
  }, [flow, mcpLiveConnected]);

  // Execute MCP tools from the Showcase Playground (live API when online, seamless local adapter when offline)
  const handleExecuteMcpTool = useCallback(
    async (tool: string, args: Record<string, unknown>): Promise<McpToolExecutionResult> => {
      if (mcpLiveConnected) {
        try {
          const res = await apiFetch(draftPath('/v1/mcp/execute', activeDraft()), {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ tool, args, actor: 'studio-playground' }),
          });
          const data = (await res.json()) as McpToolExecutionResult;
          if (data.activityEntry) {
            setMcpActivity((prev) =>
              [data.activityEntry!, ...prev.filter((e) => e.id !== data.activityEntry!.id)].slice(0, 60),
            );
          }
          return data;
        } catch {
          // Fall through to local browser execution
        }
      }

      const localAdapter: WorkspaceAdapter = {
        getSnapshot: async () => ({
          flow: structuredClone(flowRef.current),
          revision: historyRef.current.past.length + 1,
          studioState: structuredClone(studioStateRef.current),
          canUndo: historyRef.current.past.length > 0,
          canRedo: historyRef.current.future.length > 0,
          historyDepth: historyRef.current.past.length,
          activity: [...activityRef.current],
        }),
        commitFlow: async (nextFlow, meta) => {
          commitFlow(() => nextFlow);
          flowRef.current = nextFlow;
          if (meta.studioPatch) {
            applyRemoteStudioPatch(meta.studioPatch, nextFlow, false);
          }
          return {
            flow: structuredClone(nextFlow),
            revision: historyRef.current.past.length + 2,
            studioState: { ...studioStateRef.current, ...(meta.studioPatch ?? {}) },
            canUndo: true,
            canRedo: false,
            historyDepth: historyRef.current.past.length + 1,
            activity: [...activityRef.current],
          };
        },
        updateStudioState: async (patch) => {
          applyRemoteStudioPatch(patch, flowRef.current, true);
          studioStateRef.current = { ...studioStateRef.current, ...patch };
          return {
            flow: structuredClone(flowRef.current),
            revision: historyRef.current.past.length + 1,
            studioState: structuredClone(studioStateRef.current),
            canUndo: historyRef.current.past.length > 0,
            canRedo: historyRef.current.future.length > 0,
            historyDepth: historyRef.current.past.length,
            activity: [...activityRef.current],
          };
        },
        undo: async () => {
          const changed = historyRef.current.past.length > 0;
          if (changed) undo();
          return { changed, snapshot: await localAdapter.getSnapshot() };
        },
        redo: async () => {
          const changed = historyRef.current.future.length > 0;
          if (changed) redo();
          return { changed, snapshot: await localAdapter.getSnapshot() };
        },
        publishOta: async (nextFlow, placement) => {
          const res = await apiFetch(`/v1/studio/placements/${encodeURIComponent(placement)}/publish`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify(nextFlow),
          });
          if (!res.ok) {
            throw new Error(
              API_REQUIRES_KEY
                ? `Publish failed (HTTP ${res.status}). Check your workspace key and connection.`
                : 'Edge API unreachable. Start it with `npm run dev:api` to publish OTA.',
            );
          }
          return {
            publishedVersion: nextFlow.version + 1,
            placement,
            variantId: nextFlow.variantId,
            updatedAt: new Date().toISOString(),
          };
        },
        getAnalytics: async () => [
          {
            variantId: flowRef.current.variantId,
            starts: 0,
            completions: 0,
            completionRate: 0,
            steps: flowRef.current.screens.map((s) => ({
              screenId: s.id,
              views: 0,
              conversionFromStart: 0,
            })),
          },
        ],
        listPlacements: async () => [
          {
            placement: flowRef.current.placement,
            variants: [
              {
                id: flowRef.current.variantId,
                weight: 100,
                flowId: flowRef.current.id,
                name: flowRef.current.name,
                version: flowRef.current.version,
                screenCount: flowRef.current.screens.length,
                updatedAt: flowRef.current.updatedAt,
              },
            ],
          },
        ],
        recordActivity: async (entry) => {
          setMcpActivity((prev) => [entry, ...prev].slice(0, 60));
        },
      };

      const { executeMcpTool } = await loadMcpEngine();
      const result = await executeMcpTool(tool, args, localAdapter, { actor: 'studio-playground' });
      if (result.ok) {
        setToast({ kind: 'undo', msg: `MCP: ${result.summary}` });
      }
      return result;
    },
    [mcpLiveConnected, commitFlow, undo, redo, applyRemoteStudioPatch],
  );

  const editing = page === 'studio';
  useEffect(() => {
    if (editing) refreshPlacements();
  }, [editing, draftId, refreshPlacements]);
  const openSummary = library && library !== 'error' ? library.drafts.find((d) => (draftId ? d.draftId === draftId : d.current)) : undefined;
  const targets = library === null || library === 'error' ? library : publishTargets({ placement: flow.placement, uses: openSummary?.uses }, library.campaigns);
  const uses = openSummary ? liveUses(openSummary) : 0;
  const usedIn = openSummary?.uses?.filter((u) => u.live);

  const route: Route = { page, section: settingsSection, chart, ...campaignView, flow: draftId };
  const routeRef = useRef(route);
  routeRef.current = route;
  const showCampaign = ({ page: next, campaign, audience, tab: audienceTab }: Route) => {
    if (next === 'tests') setCampaignView({ campaign, audience, tab: audienceTab });
  };
  const navigate = (to: Route) => {
    if (isNewPlace(route, to)) focusTitleOnArrival();
    showCampaign(to);
    if (to.section) setSettingsSection(to.section);
    if (to.chart) setChart(to.chart);
    setPage(to.page);
  };

  // Browser Back and Forward: the address has changed already, so Studio follows it.
  useEffect(() => {
    const onPop = () => {
      const to = parseRoute(window.location.search);
      if (isNewPlace(routeRef.current, to)) focusTitleOnArrival();
      if (to.section) setSettingsSection(to.section);
      if (to.chart) setChart(to.chart);
      showCampaign(to);
      // Opening the flow also shows the editor.
      if (to.page === 'studio' && to.flow && to.flow !== activeDraft()) void openDraftRef.current(to.flow);
      else setPage(to.page);
    };
    window.addEventListener('popstate', onPop);
    return () => window.removeEventListener('popstate', onPop);
  }, []);

  // Keep the address up to date. Going to another page or flow is a step Back can undo.
  useEffect(() => {
    const params = routeParams(route);
    // The editor's view is part of its address. Elsewhere the open flow is kept for a reload.
    if (page === 'studio') {
      params.set('screen', selectedScreen.id);
      params.set('tab', tab);
      params.set('platform', platform);
      params.set('device', deviceId);
      params.set('view', canvasView);
      params.set('mode', interactive ? 'preview' : 'edit');
      params.set('appearance', previewColorMode);
    } else if (draftId) params.set('flow', draftId);
    params.set('ui', studioTheme);
    const url = `?${params.toString()}`;
    if (isNewStep(window.location.search, route)) window.history.pushState(null, '', url);
    else window.history.replaceState(null, '', url);
  }, [
    page,
    draftId,
    settingsSection,
    chart,
    campaignView,
    selectedScreen.id,
    tab,
    platform,
    deviceId,
    canvasView,
    interactive,
    studioTheme,
    previewColorMode,
  ]);

  // Keep color-scheme & theme-color synced
  useEffect(() => {
    document.documentElement.dataset.studioTheme = studioTheme;
    document.documentElement.style.colorScheme = studioTheme;
    const meta = document.querySelector('meta[name="theme-color"]');
    if (meta) {
      meta.setAttribute('content', studioTheme === 'dark' ? '#090909' : '#FFFFFF');
    }
  }, [studioTheme]);

  // Warn before navigating away with unsaved changes
  useEffect(() => {
    if (!isDirty) return;
    const onBeforeUnload = (e: BeforeUnloadEvent) => {
      e.preventDefault();
    };
    window.addEventListener('beforeunload', onBeforeUnload);
    return () => window.removeEventListener('beforeunload', onBeforeUnload);
  }, [isDirty]);

  const updateRawSelectedScreen = useCallback(
    (updater: (s: Screen) => Screen) => {
      commitFlow((prev) => ({
        ...prev,
        screens: prev.screens.map((s) => (s.id === selectedScreen.id ? updater(s) : s)),
      }));
    },
    [commitFlow, selectedScreen.id],
  );

  const updateSelectedScreen = useCallback(
    (updater: (s: Screen) => Screen) => {
      commitFlow((prev) => ({
        ...prev,
        screens: prev.screens.map((s) => {
          if (s.id !== selectedScreen.id) return s;
          if (editModeScope === 'both') return updater(s);
          const prevResolved = resolveScreenForMode(s, editModeScope);
          const nextResolved = updater(prevResolved);
          return applyScreenDiffToMode(s, prevResolved, nextResolved, editModeScope);
        }),
      }));
    },
    [commitFlow, selectedScreen.id, editModeScope],
  );

  const handleChangeEditModeScope = useCallback((nextScope: EditModeScope) => {
    setEditModeScope(nextScope);
    if (nextScope === 'light' || nextScope === 'dark') {
      setPreviewColorMode(nextScope);
    }
  }, []);

  const handleToolbarColorModeChange = useCallback(
    (nextMode: ColorMode) => {
      setPreviewColorMode(nextMode);
      if (!interactive) {
        setEditModeScope(nextMode);
      }
    },
    [interactive],
  );

  const handleThemeColorModeChange = useCallback((nextMode: ColorMode) => {
    setPreviewColorMode(nextMode);
    setEditModeScope((prev) => (prev === 'both' ? 'both' : nextMode));
  }, []);

  const handleUpdateTheme = useCallback(
    (updater: (t: Theme) => Theme) => {
      commitFlow((prev) => {
        const next = updateFlowThemeForMode(prev, previewColorMode, updater);
        const [before, after] = [resolveFlowTheme(prev, previewColorMode), resolveFlowTheme(next, previewColorMode)];
        const newFonts = before.font !== after.font || before.headingFont !== after.headingFont || before.bodyFont !== after.bodyFont;
        return newFonts ? withFontsOf(next, after) : next;
      });
    },
    [commitFlow, previewColorMode],
  );

  const handleUpdateCalculations = useCallback((calculations: Flow['calculations']) => commitFlow((prev) => ({ ...prev, calculations })), [commitFlow]);

  const handleAutoDeriveOppositeTheme = useCallback(
    (targetMode: ColorMode) => {
      const sourceMode: ColorMode = targetMode === 'light' ? 'dark' : 'light';
      commitFlow((prev) => {
        const sourceTheme = resolveFlowTheme(prev, sourceMode);
        const derived = deriveOppositeTheme(sourceTheme, targetMode);
        return updateFlowThemeForMode(prev, targetMode, () => derived);
      });
      setToast({
        kind: 'undo',
        msg: `Generated ${targetMode === 'light' ? 'Light' : 'Dark'} Mode theme from ${
          sourceMode === 'light' ? 'Light' : 'Dark'
        } Mode.`,
      });
    },
    [commitFlow],
  );

  const handleResetModeOverrides = useCallback(
    (target: SelectionTarget, mode: ColorMode, fieldPath?: string) => {
      updateRawSelectedScreen((s) => {
        if (target.kind === 'block') {
          return {
            ...s,
            blocks: s.blocks.map((b) =>
              b.id === target.blockId ? clearBlockModeOverride(b, mode, fieldPath) : b,
            ),
          };
        }
        const scopePath =
          fieldPath ??
          (target.kind === 'header' ? 'header' : target.kind === 'cta' ? 'cta' : 'frame');
        return clearScreenModeOverride(s, mode, scopePath);
      });
      setToast({
        kind: 'undo',
        msg: fieldPath
          ? `Reset ${mode === 'light' ? 'Light' : 'Dark'} Mode override back to Both.`
          : `Reset all ${mode === 'light' ? 'Light' : 'Dark'} Mode overrides on selection.`,
      });
    },
    [updateRawSelectedScreen],
  );

  const handleCopyModeOverrides = useCallback(
    (target: SelectionTarget, fromMode: ColorMode, toMode: ColorMode) => {
      updateRawSelectedScreen((s) => {
        if (target.kind === 'block') {
          return {
            ...s,
            blocks: s.blocks.map((b) =>
              b.id === target.blockId ? copyBlockModeOverrides(b, fromMode, toMode) : b,
            ),
          };
        }
        const scope =
          target.kind === 'header' ? 'header' : target.kind === 'cta' ? 'cta' : 'frame';
        return copyScreenModeOverrides(s, fromMode, toMode, scope);
      });
      setToast({
        kind: 'undo',
        msg: `Copied ${fromMode === 'light' ? 'Light' : 'Dark'} Mode overrides into ${
          toMode === 'light' ? 'Light' : 'Dark'
        } Mode.`,
      });
    },
    [updateRawSelectedScreen],
  );

  useEffect(() => {
    return () => {
      clearNudgeRun();
    };
  }, [clearNudgeRun]);

  const handleDragOffset = useCallback(
    (target: SelectionTarget, offsetX: number, offsetY: number) => {
      const applyOffset = (s: Screen): Screen => {
        if (target.kind === 'cta') {
          return { ...s, ctaStyle: { ...(s.ctaStyle ?? DEFAULT_CTA), offsetX, offsetY } };
        }
        if (target.kind === 'block') {
          return {
            ...s,
            blocks: s.blocks.map((b) =>
              b.id === target.blockId
                ? { ...b, layout: { ...(b.layout ?? DEFAULT_LAYOUT), offsetX, offsetY } }
                : b,
            ),
          };
        }
        return s;
      };

      updateFlowLive((prev) => ({
        ...prev,
        screens: prev.screens.map((s) => {
          if (s.id !== selectedScreen.id) return s;
          if (editModeScope === 'both') return applyOffset(s);
          const prevResolved = resolveScreenForMode(s, editModeScope);
          const nextResolved = applyOffset(prevResolved);
          return applyScreenDiffToMode(s, prevResolved, nextResolved, editModeScope);
        }),
      }));
    },
    [selectedScreen.id, updateFlowLive, editModeScope],
  );

  const handleDragCommit = useCallback(
    (target: SelectionTarget, offsetX: number, offsetY: number) => {
      if (nudgeRunRef.current?.timer !== null && nudgeRunRef.current?.timer !== undefined) {
        window.clearTimeout(nudgeRunRef.current.timer);
      }
      nudgeRunRef.current = null;
      const applyOffset = (s: Screen): Screen => {
        if (target.kind === 'cta') {
          return { ...s, ctaStyle: { ...(s.ctaStyle ?? DEFAULT_CTA), offsetX, offsetY } };
        }
        if (target.kind === 'block') {
          return {
            ...s,
            blocks: s.blocks.map((b) =>
              b.id === target.blockId
                ? { ...b, layout: { ...(b.layout ?? DEFAULT_LAYOUT), offsetX, offsetY } }
                : b,
            ),
          };
        }
        return s;
      };

      commitFlow((prev) => ({
        ...prev,
        screens: prev.screens.map((s) => {
          if (s.id !== selectedScreen.id) return s;
          if (editModeScope === 'both') return applyOffset(s);
          const prevResolved = resolveScreenForMode(s, editModeScope);
          const nextResolved = applyOffset(prevResolved);
          return applyScreenDiffToMode(s, prevResolved, nextResolved, editModeScope);
        }),
      }));
    },
    [selectedScreen.id, commitFlow, editModeScope],
  );

  const handleNudgeTarget = useCallback(
    (target: SelectionTarget, dx: number, dy: number) => {
      if (target.kind !== 'block' && target.kind !== 'cta') return;
      const runKey = `${selectedScreen.id}:${target.kind === 'block' ? target.blockId : 'cta'}`;
      if (nudgeRunRef.current?.key !== runKey) {
        if (nudgeRunRef.current?.timer !== null && nudgeRunRef.current?.timer !== undefined) {
          window.clearTimeout(nudgeRunRef.current.timer);
        }
        pushHistorySnapshot();
      } else if (nudgeRunRef.current.timer !== null) {
        window.clearTimeout(nudgeRunRef.current.timer);
      }

      const timer = window.setTimeout(() => {
        nudgeRunRef.current = null;
      }, NUDGE_RUN_IDLE_MS);
      nudgeRunRef.current = { key: runKey, timer };

      const applyNudge = (s: Screen): Screen => {
        if (target.kind === 'cta') {
          const c = s.ctaStyle ?? DEFAULT_CTA;
          return {
            ...s,
            ctaStyle: {
              ...c,
              offsetX: Math.max(-ELEMENT_OFFSET_X_LIMIT, Math.min(ELEMENT_OFFSET_X_LIMIT, c.offsetX + dx)),
              offsetY: Math.max(-ELEMENT_OFFSET_Y_LIMIT, Math.min(ELEMENT_OFFSET_Y_LIMIT, c.offsetY + dy)),
            },
          };
        }
        return {
          ...s,
          blocks: s.blocks.map((b) => {
            if (b.id !== target.blockId) return b;
            const l = b.layout ?? DEFAULT_LAYOUT;
            return {
              ...b,
              layout: {
                ...l,
                offsetX: Math.max(-ELEMENT_OFFSET_X_LIMIT, Math.min(ELEMENT_OFFSET_X_LIMIT, l.offsetX + dx)),
                offsetY: Math.max(-ELEMENT_OFFSET_Y_LIMIT, Math.min(ELEMENT_OFFSET_Y_LIMIT, l.offsetY + dy)),
              },
            };
          }),
        };
      };

      updateFlowLive((prev) => ({
        ...prev,
        screens: prev.screens.map((s) => {
          if (s.id !== selectedScreen.id) return s;
          if (editModeScope === 'both') return applyNudge(s);
          const prevResolved = resolveScreenForMode(s, editModeScope);
          const nextResolved = applyNudge(prevResolved);
          return applyScreenDiffToMode(s, prevResolved, nextResolved, editModeScope);
        }),
      }));
    },
    [selectedScreen.id, pushHistorySnapshot, updateFlowLive, editModeScope],
  );

  // Global keyboard shortcuts: Undo/Redo + Arrow-key nudging for selected layer/CTA
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      const isEditingField =
        target &&
        (target.tagName === 'INPUT' ||
          target.tagName === 'TEXTAREA' ||
          target.tagName === 'SELECT');
      if (isEditingField) return;
      // Other pages don't show the flow, so a key there must not change it. AI & MCP does show it.
      if (page !== 'studio' && page !== 'mcp') return;

      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'z') {
        e.preventDefault();
        if (e.shiftKey) redo();
        else undo();
        return;
      }

      if (
        page === 'studio' &&
        // Tabs and menus use the arrow keys too.
        !e.defaultPrevented &&
        !interactive &&
        canvasView === 'single' &&
        (selection.kind === 'block' || selection.kind === 'cta') &&
        ['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight'].includes(e.key)
      ) {
        e.preventDefault();
        const step = e.shiftKey ? 10 : 1;
        const dx = e.key === 'ArrowRight' ? step : e.key === 'ArrowLeft' ? -step : 0;
        const dy = e.key === 'ArrowDown' ? step : e.key === 'ArrowUp' ? -step : 0;
        handleNudgeTarget(selection, dx, dy);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [page, undo, redo, interactive, canvasView, selection, handleNudgeTarget]);

  const handleMoveFlowNodes = useCallback(
    (
      screenUpdates: Array<{ screenId: string; x: number; y: number }>,
      noteUpdates?: Array<{ noteId: string; x: number; y: number }>,
    ) => {
      const screenPosMap = new Map(screenUpdates.map((u) => [u.screenId, { x: u.x, y: u.y }]));
      const notePosMap = noteUpdates
        ? new Map(noteUpdates.map((u) => [u.noteId, { x: u.x, y: u.y }]))
        : null;

      updateFlowLive((prev) => ({
        ...prev,
        screens: prev.screens.map((s) => {
          const pos = screenPosMap.get(s.id);
          return pos ? { ...s, canvasPos: pos } : s;
        }),
        ...(notePosMap && prev.notes
          ? {
              notes: prev.notes.map((n) => {
                const pos = notePosMap.get(n.id);
                return pos ? { ...n, x: pos.x, y: pos.y } : n;
              }),
            }
          : {}),
      }));
    },
    [updateFlowLive],
  );

  const handleDuplicateScreenFromMap = useCallback(
    (screen: Screen, canvasPos: { x: number; y: number }) => {
      const suffix = `${Date.now().toString(36).slice(-4)}${Math.random().toString(36).slice(2, 4)}`;
      const copy: Screen = {
        ...structuredClone(screen),
        id: `${screen.id}_copy_${suffix}`,
        name: `${screen.name} Copy`,
        canvasPos,
        next: [],
        disconnected: true,
        blocks: screen.blocks.map((b, i) => ({
          ...structuredClone(b),
          id: `${b.type}_${suffix}_${i}`,
        })),
      };
      const idx = flow.screens.findIndex((s) => s.id === screen.id);
      commitFlow((prev) => {
        const screens = [...prev.screens];
        screens.splice(idx + 1, 0, copy);
        return { ...prev, screens };
      });
      setSelectedScreenId(copy.id);
      setSelection({ kind: 'frame' });
      setToast({
        kind: 'undo',
        msg: `Duplicated “${screen.name}”. Connect its ports in the Flow Map before publishing.`,
      });
    },
    [flow.screens, commitFlow],
  );

  const handleBreakEdge = useCallback(
    (edge: FlowMapEdgeContext) => {
      const srcScreen = flow.screens.find((s) => s.id === edge.sourceScreenId);
      const tgtName =
        edge.targetId === COMPLETE_TARGET
          ? 'Finish'
          : flow.screens.find((s) => s.id === edge.targetId)?.name ?? edge.targetId;

      commitFlow((prev) => ({
        ...prev,
        screens: prev.screens.map((s) => {
          if (s.id !== edge.sourceScreenId) return s;
          if (!edge.isImplicitLinear && edge.ruleIndex !== undefined) {
            const removed = s.next[edge.ruleIndex];
            const remaining = s.next.filter((_, idx) => idx !== edge.ruleIndex);
            const brokeDefault = !removed?.when || remaining.length === 0;
            return {
              ...s,
              next: remaining,
              disconnected: brokeDefault ? true : s.disconnected,
            };
          }
          return {
            ...s,
            disconnected: true,
          };
        }),
      }));

      setToast({
        kind: 'undo',
        msg: `Disconnected “${srcScreen?.name ?? edge.sourceScreenId}” → “${tgtName}”. Drag output port to reconnect.`,
      });
    },
    [flow.screens, commitFlow],
  );

  const handleConnectEdge = useCallback(
    (sourceScreenId: string, targetId: string) => {
      if (sourceScreenId === targetId) return;
      const srcScreen = flow.screens.find((s) => s.id === sourceScreenId);
      const tgtName =
        targetId === COMPLETE_TARGET
          ? 'Finish'
          : flow.screens.find((s) => s.id === targetId)?.name ?? targetId;

      commitFlow((prev) => ({
        ...prev,
        screens: prev.screens.map((s) => {
          if (s.id !== sourceScreenId) return s;
          const conditionalRules = s.next.filter((r) => Boolean(r.when));
          const { disconnected: _cleared, ...rest } = s;
          return {
            ...rest,
            next: [...conditionalRules, { target: targetId }],
          };
        }),
      }));

      setToast({
        kind: 'ok',
        msg: `Connected “${srcScreen?.name ?? sourceScreenId}” → “${tgtName}”.`,
      });
    },
    [flow.screens, commitFlow],
  );

  const handleInsertScreenOnEdge = useCallback((edge: FlowMapEdgeContext) => {
    setPendingInsertEdge(edge);
    setAddScreenModalOpen(true);
  }, []);

  const handleResetFlowLayout = useCallback(() => {
    commitFlow((prev) => ({
      ...prev,
      screens: prev.screens.map((s) => ({ ...s, canvasPos: undefined })),
    }));
  }, [commitFlow]);

  const handleAddStickyNote = useCallback(
    (note: StickyNote) => {
      commitFlow((prev) => ({
        ...prev,
        notes: [...(prev.notes ?? []), note],
      }));
    },
    [commitFlow],
  );

  const handleUpdateStickyNote = useCallback(
    (noteId: string, updater: (n: StickyNote) => StickyNote) => {
      updateFlowLive((prev) => ({
        ...prev,
        notes: (prev.notes ?? []).map((n) => (n.id === noteId ? updater(n) : n)),
      }));
    },
    [updateFlowLive],
  );

  const handleMoveStickyNote = useCallback(
    (noteId: string, x: number, y: number) => {
      updateFlowLive((prev) => ({
        ...prev,
        notes: (prev.notes ?? []).map((n) => (n.id === noteId ? { ...n, x, y } : n)),
      }));
    },
    [updateFlowLive],
  );

  const handleResizeStickyNote = useCallback(
    (noteId: string, width: number, height: number) => {
      updateFlowLive((prev) => ({
        ...prev,
        notes: (prev.notes ?? []).map((n) => (n.id === noteId ? { ...n, width, height } : n)),
      }));
    },
    [updateFlowLive],
  );

  /** Shows a flow in the editor, from its entry screen. */
  const focusEditor = (next: Flow) => {
    setSelectedScreenId(next.entryScreenId);
    const entry = next.screens.find((s) => s.id === next.entryScreenId) ?? next.screens[0];
    setSelection(entry?.blocks[0] ? { kind: 'block', blockId: entry.blocks[0].id } : { kind: 'frame' });
    setPreviewColorMode(inferThemeMode(next.theme));
    setEditModeScope('both');
    setInteractive(false);
    setCanvasView('single');
    setTab('design');
    setPage('studio');
  };

  /**
   * Opens another of the workspace's flows, with its own draft and a fresh undo history.
   * `announce` also makes it current, so AI tools work on it.
   */
  const openDraft = async (id: string, announce = true): Promise<boolean> => {
    try {
      if (agentTurnActiveRef.current) throw new Error('The agent is editing. Open another flow when it finishes.');
      await flushDraft();
      if (announce) {
        const res = await apiFetch(`/v1/studio/drafts/${encodeURIComponent(id)}/open`, { method: 'POST' });
        if (!res.ok) throw new Error(((await res.json().catch(() => ({}))) as { error?: string }).error);
      }
      const res = await apiFetch(draftPath('/v1/workspace', id));
      if (!res.ok) throw new Error();
      const snap = (await res.json()) as WorkspaceSnapshot;
      setActiveDraft(id);
      setDraftId(id);
      lastRemoteRevisionRef.current = snap.revision;
      syncedFlowRef.current = snap.flow;
      clearNudgeRun();
      setHistory({ past: [], present: snap.flow, future: [] });
      setIsDirty(false);
      focusEditor(snap.flow);
      return true;
    } catch (err) {
      setToast({ kind: 'err', msg: (err instanceof Error && err.message) || 'Couldn’t open that flow. Check your connection and try again.' });
      return false;
    }
  };
  openDraftRef.current = openDraft;

  const creatingRef = useRef(false);
  /**
   * Adds a flow to the library with `content` as its draft, and opens it. The flow that was open
   * keeps its content and its campaigns. The new one is in no campaign until someone adds it.
   */
  const createFlow = async (content: Flow, baseName: string): Promise<void> => {
    // A second click would make a second flow.
    if (creatingRef.current) return;
    creatingRef.current = true;
    try {
      if (agentTurnActiveRef.current) throw new Error('The agent is editing. Create a flow when it finishes.');
      await flushDraft();
      const { drafts } = (await request('/v1/studio/drafts', 'GET')) as { drafts: FlowDraftSummary[] };
      const name = freshName(baseName, drafts.map((d) => d.name));
      const { draft } = (await request('/v1/studio/drafts', 'POST', { name, flow: content })) as { draft: FlowDraftSummary };
      if (!(await openDraft(draft.draftId))) return;
      setToast({ kind: 'added', msg: `“${name}” is a new flow in your library. Nobody gets it yet.`, flow: { draftId: draft.draftId, name } });
    } catch (err) {
      setToast({ kind: 'err', msg: `Couldn’t create the flow. ${reasonOf(err)}` });
    } finally {
      creatingRef.current = false;
    }
  };

  const handleUseAppTemplate = (tpl: FlowTemplate) => createFlow(tpl.flow, tpl.kind);

  const handleStartBlankFlow = () => {
    const blankScreen = createScreenFromTemplate('blank');
    return createFlow({ ...structuredClone(DEMO_FLOW), entryScreenId: blankScreen.id, screens: [blankScreen], notes: [] }, 'Untitled flow');
  };

  const addToCampaign = (campaign: string | null, id: string) => {
    setChoosingFor(null);
    setAddingDraft(id);
    navigate(campaign ? { page: 'tests', campaign, audience: EVERYONE_ELSE } : { page: 'tests' });
  };

  const handleDeleteStickyNote = useCallback(
    (noteId: string) => {
      commitFlow((prev) => ({
        ...prev,
        notes: (prev.notes ?? []).filter((n) => n.id !== noteId),
      }));
    },
    [commitFlow],
  );

  const handlePlatformChange = (nextPlatform: PreviewPlatform) => {
    setPlatform(nextPlatform);
    setDeviceId(DEFAULT_DEVICE_BY_PLATFORM[nextPlatform]);
  };

  const handleSelectTarget = (target: SelectionTarget) => {
    setSelection(target);
    setTab((prev) => (prev === 'prototype' ? 'prototype' : 'design'));
  };

  const handleAddScreen = (kind: ScreenTemplateKind) => {
    const newScreen = createScreenFromTemplate(kind);

    if (pendingInsertEdge) {
      const edge = pendingInsertEdge;
      const positionedNew: Screen = {
        ...newScreen,
        canvasPos: {
          x: Math.round(edge.midX - 115),
          y: Math.round(edge.midY - 240),
        },
        next: [{ target: edge.targetId }],
      };

      const srcName = flow.screens.find((s) => s.id === edge.sourceScreenId)?.name ?? 'Screen';
      const tgtName =
        edge.targetId === COMPLETE_TARGET
          ? 'Finish'
          : flow.screens.find((s) => s.id === edge.targetId)?.name ?? 'Next Screen';

      commitFlow((prev) => {
        const srcIdx = prev.screens.findIndex((s) => s.id === edge.sourceScreenId);
        const updatedScreens = prev.screens.map((s) => {
          if (s.id !== edge.sourceScreenId) return s;
          if (!edge.isImplicitLinear && edge.ruleIndex !== undefined) {
            return {
              ...s,
              next: s.next.map((rule, idx) =>
                idx === edge.ruleIndex ? { ...rule, target: positionedNew.id } : rule,
              ),
            };
          }
          const { disconnected: _cleared, ...rest } = s;
          return {
            ...rest,
            next: [...s.next, { target: positionedNew.id }],
          };
        });
        const insertAt = srcIdx >= 0 ? srcIdx + 1 : updatedScreens.length;
        updatedScreens.splice(insertAt, 0, positionedNew);
        return { ...prev, screens: updatedScreens };
      });

      setPendingInsertEdge(null);
      setSelectedScreenId(positionedNew.id);
      setSelection(
        positionedNew.blocks[0]
          ? { kind: 'block', blockId: positionedNew.blocks[0].id }
          : { kind: 'frame' },
      );
      setToast({
        kind: 'undo',
        msg: `Inserted “${positionedNew.name}” between “${srcName}” and “${tgtName}”.`,
      });
      return;
    }

    commitFlow((prev) => {
      const nextScreens = [...prev.screens];
      const last = nextScreens[nextScreens.length - 1];
      if (last && !last.disconnected) {
        const completeRuleIdx = last.next.findIndex((r) => !r.when && r.target === COMPLETE_TARGET);
        if (completeRuleIdx >= 0) {
          nextScreens[nextScreens.length - 1] = {
            ...last,
            next: last.next.map((r, i) =>
              i === completeRuleIdx ? { ...r, target: newScreen.id } : r,
            ),
          };
        }
      }
      return {
        ...prev,
        screens: [...nextScreens, { ...newScreen, next: [{ target: COMPLETE_TARGET }] }],
      };
    });
    setSelectedScreenId(newScreen.id);
    setSelection(
      newScreen.blocks[0] ? { kind: 'block', blockId: newScreen.blocks[0].id } : { kind: 'frame' },
    );
    setInteractive(false);
    setTab('design');
  };

  const openInsertPanel = useCallback(
    (explicitPlacement?: ElementPlacementPreset) => {
      if (explicitPlacement) {
        setInsertPlacement(explicitPlacement);
      } else if (selection.kind === 'header') {
        setInsertPlacement('header');
      } else if (selection.kind === 'cta') {
        setInsertPlacement('footer');
      } else if (selection.kind === 'block') {
        const currentBlock = selectedScreen.blocks.find((b) => b.id === selection.blockId);
        if (currentBlock?.slot === 'header') {
          setInsertPlacement('header');
        } else if (currentBlock?.slot === 'footer') {
          setInsertPlacement('footer');
        } else if (currentBlock?.layout?.verticalAlign === 'top') {
          setInsertPlacement('body_top');
        } else if (currentBlock?.layout?.verticalAlign === 'center') {
          setInsertPlacement('body_center');
        } else if (currentBlock?.layout?.verticalAlign === 'bottom') {
          setInsertPlacement('body_bottom');
        } else {
          setInsertPlacement('body_flow');
        }
      } else {
        setInsertPlacement('body_flow');
      }
      setInsertOpen(true);
    },
    [selection, selectedScreen.blocks],
  );

  /** Adds an element at the end, or before another one. */
  const handleAddElement = (newBlock: Block, placement: ElementPlacementPreset, beforeId?: string) => {
    updateRawSelectedScreen((s) => {
      const at = beforeId ? s.blocks.findIndex((b) => b.id === beforeId) : -1;
      return { ...s, blocks: at < 0 ? [...s.blocks, newBlock] : [...s.blocks.slice(0, at), newBlock, ...s.blocks.slice(at)] };
    });
    setSelection({ kind: 'block', blockId: newBlock.id });
    setTab('design');
    setInteractive(false);
    // It shows as selected on the phone. A message would push the canvas down between two inserts.
    setAdded(`Added “${getBlockDisplayName(newBlock)}” to ${getPlacementLabel(placement)} on ${selectedScreen.name}.`);
  };

  /** The screen as it's edited: its shared look, or the one of a mode. */
  const layerScreen = editModeScope === 'both' ? selectedScreen : resolveScreenForMode(selectedScreen, editModeScope);

  const startShapeTool = (kind: ShapeKind) => {
    goToEditor('single');
    setInteractive(false);
    setLastShape(kind);
    setShapeTool(kind);
  };

  const handleDrawShape = (shape: Shape, at: { offsetX: number; offsetY: number }) => {
    setShapeTool(null);
    handleAddElement(shapeBlock(shape, at), 'body_top');
  };

  const handleChangeElement = (blockId: string, change: ElementChange) => {
    updateSelectedScreen((s) => ({
      ...s,
      blocks: s.blocks.map((b) => (b.id === blockId ? withChange(b, change) : b)),
    }));
  };

  /** Brings an element forward or sends it back, among those in its part of the screen. */
  const handleMoveLayer = (blockId: string, move: LayerMove) => {
    if (moveLayer(layerScreen, blockId, move) === layerScreen) return;
    updateSelectedScreen((s) => moveLayer(s, blockId, move));
  };

  const menuFor = (blockId: string): MenuItem[] => {
    const room = layerRoom(layerScreen, blockId);
    return [
      ...LAYER_MOVES.map(({ move, label, shortcut }) => ({
        label,
        shortcut: formatShortcut(shortcut),
        disabled: move === 'front' || move === 'forward' ? !room.forward : !room.backward,
        onSelect: () => handleMoveLayer(blockId, move),
      })),
      { label: 'Duplicate', shortcut: formatShortcut('mod+d'), separated: true, onSelect: () => duplicateBlock(blockId) },
      { label: 'Delete', shortcut: formatShortcut('backspace'), disabled: selectedScreen.blocks.length <= 1, onSelect: () => deleteBlock(blockId) },
    ];
  };

  const moveBlock = (blockId: string, dir: -1 | 1) => {
    updateRawSelectedScreen((s) => {
      const idx = s.blocks.findIndex((b) => b.id === blockId);
      const targetIdx = idx + dir;
      if (idx < 0 || targetIdx < 0 || targetIdx >= s.blocks.length) return s;
      const next = [...s.blocks];
      const [item] = next.splice(idx, 1);
      next.splice(targetIdx, 0, item!);
      return { ...s, blocks: next };
    });
  };

  const duplicateBlock = (blockId: string) => {
    const src = selectedScreen.blocks.find((b) => b.id === blockId);
    if (!src) return;
    const copy: Block = {
      ...structuredClone(src),
      id: `${src.type}_${Date.now().toString(36).slice(-4)}`,
    };
    const idx = selectedScreen.blocks.findIndex((b) => b.id === blockId);
    updateRawSelectedScreen((s) => {
      const next = [...s.blocks];
      next.splice(idx + 1, 0, copy);
      return { ...s, blocks: next };
    });
    setSelection({ kind: 'block', blockId: copy.id });
  };

  const deleteBlock = (blockId: string) => {
    if (selectedScreen.blocks.length <= 1) return;
    const removed = selectedScreen.blocks.find((b) => b.id === blockId);
    updateRawSelectedScreen((s) => ({
      ...s,
      blocks: s.blocks.filter((b) => b.id !== blockId),
    }));
    const remaining = selectedScreen.blocks.find((b) => b.id !== blockId);
    setSelection(remaining ? { kind: 'block', blockId: remaining.id } : { kind: 'frame' });
    if (removed) {
      setToast({ kind: 'undo', msg: `Removed layer “${getBlockDisplayName(removed)}”.` });
    }
  };

  const duplicateScreen = (screen: Screen) => {
    const suffix = `${Date.now().toString(36).slice(-4)}${Math.random().toString(36).slice(2, 4)}`;
    const copy: Screen = {
      ...structuredClone(screen),
      id: `${screen.id}_copy_${suffix}`,
      name: `${screen.name} Copy`,
      canvasPos: screen.canvasPos
        ? { x: screen.canvasPos.x + 36, y: screen.canvasPos.y + 44 }
        : undefined,
      next: [],
      disconnected: true,
      blocks: screen.blocks.map((b, i) => ({
        ...structuredClone(b),
        id: `${b.type}_${suffix}_${i}`,
      })),
    };
    const idx = flow.screens.findIndex((s) => s.id === screen.id);
    commitFlow((prev) => {
      const screens = [...prev.screens];
      screens.splice(idx + 1, 0, copy);
      return { ...prev, screens };
    });
    setSelectedScreenId(copy.id);
    setSelection({ kind: 'frame' });
  };

  const moveScreen = (index: number, direction: -1 | 1) => {
    const targetIndex = index + direction;
    if (targetIndex < 0 || targetIndex >= flow.screens.length) return;
    commitFlow((prev) => {
      const screens = [...prev.screens];
      const [item] = screens.splice(index, 1);
      screens.splice(targetIndex, 0, item!);
      return { ...prev, screens };
    });
  };

  const confirmDeleteScreen = () => {
    if (!pendingDelete || flow.screens.length <= 1) return;
    const screen = pendingDelete;
    commitFlow((prev) => {
      const remaining = prev.screens
        .filter((s) => s.id !== screen.id)
        .map((s) => ({
          ...s,
          next: s.next.filter((r) => r.target !== screen.id),
        }));
      const nextEntry = prev.entryScreenId === screen.id ? remaining[0]!.id : prev.entryScreenId;
      return { ...prev, entryScreenId: nextEntry, screens: remaining };
    });
    if (selectedScreenId === screen.id) {
      const fallback = flow.screens.find((s) => s.id !== screen.id);
      if (fallback) {
        setSelectedScreenId(fallback.id);
        setSelection({ kind: 'frame' });
      }
    }
    setPendingDelete(null);
    setToast({ kind: 'undo', msg: `Deleted screen “${screen.name}”.` });
  };

  const referencingCount = useMemo(() => {
    if (!pendingDelete) return 0;
    return flow.screens.reduce(
      (count, s) => count + s.next.filter((r) => r.target === pendingDelete.id).length,
      0,
    );
  }, [flow.screens, pendingDelete]);

  // ── Command palette and editor shortcuts (DESIGN.md → "Keyboard shortcuts") ──
  const ZOOM_MIN = 0.45;
  const ZOOM_MAX = 1;
  const ZOOM_FIT = 0.64;
  const zoomBy = (delta: number) =>
    setZoom((z) => Math.max(ZOOM_MIN, Math.min(ZOOM_MAX, Number((z + delta).toFixed(2)))));

  const duplicateSelection = () => {
    if (selection.kind === 'block') duplicateBlock(selection.blockId);
    else duplicateScreen(selectedScreen);
  };
  const deleteSelection = () => {
    if (selection.kind === 'block') deleteBlock(selection.blockId);
    else if (selection.kind === 'frame' && flow.screens.length > 1) setPendingDelete(selectedScreen);
  };
  const goToEditor = (view?: CanvasView) => {
    setPage('studio');
    if (view) setCanvasView(view);
  };
  const togglePreview = () => {
    goToEditor('single');
    setInteractive((v) => !v);
  };

  const openSettings = (section: SettingsSection = 'account') => {
    setSettingsSection(section);
    setPage('settings');
  };

  const commands: Command[] = [
    ...(['overview', 'home', 'tests', 'studio', 'analytics', 'templates', 'connect', 'mcp', 'settings'] as const).map(
      (target): Command => ({
        id: `page-${target}`,
        title: `Go to ${PAGE_LABELS[target]}`,
        group: 'Navigate',
        keywords: 'page open switch',
        shortcut: PAGE_SHORTCUTS[target],
        disabled: page === target,
        run: () => navigate({ page: target }),
      }),
    ),
    { id: 'api-keys', title: 'API keys', group: 'Navigate', keywords: 'publishable secret token', run: () => openSettings('keys') },
    { id: 'undo', title: 'Undo', group: 'Edit', shortcut: 'mod+z', disabled: history.past.length === 0, run: undo },
    { id: 'redo', title: 'Redo', group: 'Edit', shortcut: 'mod+shift+z', disabled: history.future.length === 0, run: redo },
    {
      id: 'duplicate',
      title: selection.kind === 'block' ? 'Duplicate layer' : 'Duplicate screen',
      group: 'Edit',
      shortcut: 'mod+d',
      keywords: 'copy clone',
      run: () => {
        goToEditor();
        duplicateSelection();
      },
    },
    {
      id: 'delete',
      title: selection.kind === 'block' ? 'Delete layer' : 'Delete screen…',
      group: 'Edit',
      shortcut: 'backspace',
      keywords: 'remove',
      disabled: selection.kind === 'block' ? selectedScreen.blocks.length <= 1 : selection.kind !== 'frame' || flow.screens.length <= 1,
      run: deleteSelection,
    },
    ...LAYER_MOVES.map(
      ({ move, label, shortcut }): Command => ({
        id: `layer-${move}`,
        title: label,
        group: 'Edit',
        shortcut,
        keywords: 'layer order z index arrange',
        disabled: selection.kind !== 'block' || !layerRoom(layerScreen, selection.blockId)[move === 'front' || move === 'forward' ? 'forward' : 'backward'],
        run: () => selection.kind === 'block' && handleMoveLayer(selection.blockId, move),
      }),
    ),
    ...SHAPE_TOOLS.map(
      ({ kind, label, shortcut }): Command => ({ id: `shape-${kind}`, title: `Draw: ${label.toLowerCase()}`, group: 'Edit', shortcut, keywords: 'shape add insert', run: () => startShapeTool(kind) }),
    ),
    { id: 'add-element', title: 'Add element…', group: 'Edit', keywords: 'insert block text image button', run: () => { goToEditor(); openInsertPanel(); } },
    { id: 'brand-assets', title: 'Brand assets', group: 'Edit', keywords: 'logo favicon app icon images pictures upload', run: () => { goToEditor(); setPanelsHidden(false); setLeftQuery(''); setLeftTab('assets'); } },
    { id: 'add-screen', title: 'Add screen…', group: 'Edit', keywords: 'new page insert', run: () => { goToEditor(); setAddScreenModalOpen(true); } },
    { id: 'view-device', title: 'Device view', group: 'View', keywords: 'single phone', disabled: page === 'studio' && canvasView === 'single', run: () => goToEditor('single') },
    { id: 'view-canvas', title: 'Canvas view', group: 'View', keywords: 'flow map artboards', disabled: page === 'studio' && canvasView === 'map', run: () => goToEditor('map') },
    { id: 'preview', title: interactive ? 'Stop preview' : 'Preview flow', group: 'View', shortcut: 'mod+enter', keywords: 'play run interactive', run: togglePreview },
    { id: 'output', title: outputOpen ? 'Hide output' : 'Show output', group: 'View', keywords: 'answers result json response developer code agent integrate', run: () => { goToEditor(); setOutputOpen(page !== 'studio' || !outputOpen); } },
    { id: 'panels', title: panelsHidden ? 'Show panels' : 'Hide panels', group: 'View', shortcut: 'mod+backslash', keywords: 'sidebar focus', run: () => setPanelsHidden((v) => !v) },
    { id: 'zoom-in', title: 'Zoom in', group: 'View', shortcut: 'mod+plus', run: () => { goToEditor('single'); zoomBy(0.08); } },
    { id: 'zoom-out', title: 'Zoom out', group: 'View', shortcut: 'mod+minus', run: () => { goToEditor('single'); zoomBy(-0.08); } },
    { id: 'zoom-fit', title: 'Zoom to fit', group: 'View', shortcut: 'shift+1', run: () => { goToEditor('single'); setZoom(ZOOM_FIT); } },
    { id: 'zoom-100', title: 'Zoom to 100%', group: 'View', shortcut: 'shift+0', run: () => { goToEditor('single'); setZoom(ZOOM_MAX); } },
    {
      id: 'preview-mode',
      title: previewColorMode === 'dark' ? 'Preview app in light mode' : 'Preview app in dark mode',
      group: 'View',
      keywords: 'appearance color scheme',
      run: () => setPreviewColorMode((m) => (m === 'dark' ? 'light' : 'dark')),
    },
    {
      id: 'studio-theme',
      title: studioTheme === 'dark' ? 'Light interface' : 'Dark interface',
      group: 'View',
      keywords: 'theme appearance studio',
      run: () => setStudioTheme((t) => (t === 'dark' ? 'light' : 'dark')),
    },
    ...flow.screens.map(
      (screen, index): Command => ({
        id: `screen-${screen.id}`,
        title: `${index + 1}. ${screen.name}`,
        group: 'Screens',
        keywords: `go to screen ${screen.id}`,
        run: () => {
          goToEditor();
          setSelectedScreenId(screen.id);
          setSelection({ kind: 'frame' });
        },
      }),
    ),
  ];

  // Latest actions for the window listener, without re-subscribing on every render.
  const addText = () => {
    goToEditor('single');
    handleAddElement(createBlockByKind('heading'), 'body_flow');
  };

  const shortcutActions = useRef({ duplicateSelection, deleteSelection, togglePreview, zoomBy, startShapeTool, handleMoveLayer, addText });
  shortcutActions.current = { duplicateSelection, deleteSelection, togglePreview, zoomBy, startShapeTool, handleMoveLayer, addText };

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (matchShortcut(e, 'mod+k') || matchShortcut(e, 'mod+slash')) {
        e.preventDefault();
        setPaletteOpen((v) => !v);
        return;
      }
      // Mode shortcuts (⌥1 Editor, ⌥4 Connect…) work on every page, but never while typing.
      if (!isTypingTarget(e.target)) {
        for (const [target, spec] of Object.entries(PAGE_SHORTCUTS) as Array<[StudioPage, string]>) {
          if (matchShortcut(e, spec)) {
            e.preventDefault();
            setPaletteOpen(false);
            focusTitleOnArrival();
            if (target === 'tests') setCampaignView({});
            setPage(target);
            return;
          }
        }
      }
      if (paletteOpen || page !== 'studio') return;
      const actions = shortcutActions.current;
      if (matchShortcut(e, 'mod+backslash')) {
        e.preventDefault();
        setPanelsHidden((v) => !v);
        return;
      }
      if (matchShortcut(e, 'mod+enter')) {
        e.preventDefault();
        actions.togglePreview();
        return;
      }
      if (isTypingTarget(e.target) || document.querySelector('[aria-modal="true"]')) return;
      const tool = !interactive && canvasView === 'single' ? SHAPE_TOOLS.find((t) => t.shortcut && matchShortcut(e, t.shortcut)) : undefined;
      const layerMove = !interactive && selection.kind === 'block' ? LAYER_MOVES.find((m) => matchShortcut(e, m.shortcut)) : undefined;
      if (tool) {
        actions.startShapeTool(tool.kind);
      } else if (layerMove && selection.kind === 'block') {
        // ⌘[ is also the browser's Back.
        e.preventDefault();
        actions.handleMoveLayer(selection.blockId, layerMove.move);
      } else if (!interactive && canvasView === 'single' && matchShortcut(e, 't')) {
        actions.addText();
      } else if (matchShortcut(e, 'escape') && shapeTool) {
        setShapeTool(null);
      } else if (matchShortcut(e, 'mod+d')) {
        e.preventDefault();
        if (!interactive) actions.duplicateSelection();
      } else if ((matchShortcut(e, 'backspace') || matchShortcut(e, 'delete')) && !interactive) {
        e.preventDefault();
        actions.deleteSelection();
      } else if (canvasView === 'single' && matchShortcut(e, 'mod+plus')) {
        e.preventDefault();
        actions.zoomBy(0.08);
      } else if (canvasView === 'single' && matchShortcut(e, 'mod+minus')) {
        e.preventDefault();
        actions.zoomBy(-0.08);
      } else if (canvasView === 'single' && matchShortcut(e, 'shift+1')) {
        setZoom(ZOOM_FIT);
      } else if (canvasView === 'single' && matchShortcut(e, 'shift+0')) {
        setZoom(ZOOM_MAX);
      } else if (canvasView === 'single' && matchShortcut(e, 'escape') && selection.kind !== 'frame') {
        setSelection({ kind: 'frame' });
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [paletteOpen, page, canvasView, interactive, selection, shapeTool]);

  /** Publishes the draft OTA. Callers confirm first (invariant 6). Resolves true on success. */
  const publishOta = async (): Promise<boolean> => {
    if (!isFlowPublishable) {
      setPublishErrorOpen(true);
      return false;
    }
    setPublishing(true);
    setToast({ kind: 'idle', msg: '' });
    try {
      const res = await apiFetch(draftPath(`/v1/studio/placements/${encodeURIComponent(flow.placement)}/publish`, activeDraft()), {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
        },
        body: JSON.stringify(flow),
      });
      if (!res.ok) {
        const err = (await res.json().catch(() => ({}))) as { error?: string };
        throw new Error(err.error ?? 'Publish failed — verify the Edge API is running.');
      }
      const data = (await res.json()) as {
        placement: { variants: Array<{ flow: Flow }> };
        variantId?: string;
      };
      const published = data.placement.variants.find(
        (v) => v.flow.variantId === (data.variantId ?? flow.variantId),
      )?.flow;
      if (published) {
        setHistory((h) => ({ ...h, present: published }));
      }
      setIsDirty(false);
      setToast({
        kind: 'ok',
        msg: `Published v${published?.version ?? flow.version + 1} OTA to “${flow.placement}”.`,
      });
      refreshPlacements();
      return true;
    } catch (err) {
      setToast({
        kind: 'err',
        msg:
          err instanceof Error
            ? API_REQUIRES_KEY
              ? err.message
              : `${err.message} Start the API with “npm run dev:api”.`
            : API_REQUIRES_KEY
              ? 'Could not reach the Kopees API. Check your connection and retry.'
              : 'Could not reach the Edge API. Run “npm run dev:api” and retry.',
      });
      return false;
    } finally {
      setPublishing(false);
    }
  };

  return (
    <div className={`studio-root${page === 'studio' ? '' : ' with-sidebar'}`} data-studio-theme={studioTheme}>
      <a href="#studio-main" className="skip-link">
        Skip to Workspace
      </a>

      {page !== 'studio' && (
        <AppSidebar
          route={route}
          onNavigate={navigate}
          compact={page === 'tests' && Boolean(campaignView.campaign)}
          live={{ connect: sdkLive }}
          studioTheme={studioTheme}
          onToggleTheme={() => setStudioTheme((t) => (t === 'dark' ? 'light' : 'dark'))}
          onOpenPalette={() => setPaletteOpen(true)}
        />
      )}

      {/* The editor's top bar (DESIGN.md → Studio UX v2 → Shell) */}
      {page === 'studio' && (
      <header className="topbar">
        <div className="topbar-left">
          <a
            href={hrefOf({ page: 'home' })}
            className="editor-back"
            onClick={(e) => {
              if (!isPlainClick(e)) return;
              e.preventDefault();
              navigate({ page: 'home' });
            }}
          >
            <svg width="14" height="14" viewBox="0 0 16 16" aria-hidden="true">
              <path d="M10 3.5 5.5 8l4.5 4.5" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" />
            </svg>
            <span className="sr-only">Back to </span>
            {PAGE_LABELS.home}
          </a>
            <div className="insert-tools" role="group" aria-label="Insert">
              <button
                type="button"
                className="icon-btn"
                aria-label="Add screen"
                title="Add screen"
                onClick={() => setAddScreenModalOpen(true)}
              >
                <IconInsertScreen />
              </button>
              <button
                type="button"
                className={`icon-btn${insertOpen ? ' is-on' : ''}`}
                aria-label="Insert"
                aria-expanded={insertOpen}
                title="Insert"
                onClick={() => {
                  if (insertOpen) return setInsertOpen(false);
                  goToEditor('single');
                  setInteractive(false);
                  openInsertPanel();
                }}
              >
                <IconPlus />
              </button>
              <div className="shape-tool">
                <button
                  type="button"
                  className={`icon-btn${shapeTool ? ' is-on' : ''}`}
                  aria-label={`Draw a shape: ${shapeLabel(lastShape).toLowerCase()}`}
                  aria-pressed={shapeTool !== null}
                  title={`${shapeLabel(lastShape)}: drag on the phone to draw`}
                  onClick={() => (shapeTool ? setShapeTool(null) : startShapeTool(lastShape))}
                >
                  <ShapeIcon kind={lastShape} />
                </button>
                <MenuButton
                  label="Choose a shape"
                  className="shape-tool-more"
                  items={SHAPE_TOOLS.map(({ kind, label, shortcut }) => ({
                    label,
                    icon: <ShapeIcon kind={kind} />,
                    shortcut: shortcut && formatShortcut(shortcut),
                    onSelect: () => startShapeTool(kind),
                  }))}
                >
                  <IconChevronDown size={10} />
                </MenuButton>
              </div>
              <button type="button" className="icon-btn" aria-label="Add text" title={`Text (${formatShortcut('t')})`} onClick={addText}>
                <IconInsertText />
              </button>
            </div>
        </div>

          <div className="topbar-title" translate="no">
            <span className="topbar-flow-name">{flow.name}</span>
            <span className="topbar-dot" aria-hidden="true">
              ·
            </span>
            {openSummary && (
              <a
                className="placement-pill"
                translate="yes"
                href={hrefOf(usedIn?.length === 1 ? { page: 'tests', campaign: usedIn[0]!.placement } : { page: 'tests' })}
                onClick={(e) => {
                  if (!isPlainClick(e)) return;
                  e.preventDefault();
                  navigate(usedIn?.length === 1 ? { page: 'tests', campaign: usedIn[0]!.placement } : { page: 'tests' });
                }}
              >
                {uses > 0 && <span className="placement-pill-dot" aria-hidden="true" />}
                {uses > 0 ? `In ${uses} ${uses === 1 ? 'campaign' : 'campaigns'}` : 'Not in use'}
              </a>
            )}
            <span className="file-version tabular">
              v{flow.version}
              {isDirty ? ' · Unsaved' : ''}
            </span>
          </div>

        <div className="topbar-right">
          <button
            type="button"
            className="palette-trigger"
            aria-label={`Search commands ${formatShortcut('mod+k')}`}
            aria-keyshortcuts="Meta+K Control+K"
            onClick={() => setPaletteOpen(true)}
          >
            <svg width="13" height="13" viewBox="0 0 16 16" aria-hidden="true">
              <circle cx="7" cy="7" r="4.75" fill="none" stroke="currentColor" strokeWidth="1.5" />
              <path d="M10.5 10.5L14 14" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" />
            </svg>
            <kbd className="palette-kbd">{formatShortcut('mod+k')}</kbd>
          </button>
          <AccountMenu onOpenSettings={openSettings} />
              <div className="history-group" role="group" aria-label="History">
                <button
                  type="button"
                  className="icon-btn"
                  aria-label={`Undo (${formatShortcut('mod+z')})`}
                  title={`Undo (${formatShortcut('mod+z')})`}
                  disabled={history.past.length === 0}
                  onClick={undo}
                >
                  <IconUndo size={14} />
                </button>
                <button
                  type="button"
                  className="icon-btn"
                  aria-label={`Redo (${formatShortcut('mod+shift+z')})`}
                  title={`Redo (${formatShortcut('mod+shift+z')})`}
                  disabled={history.future.length === 0}
                  onClick={redo}
                >
                  <IconRedo size={14} />
                </button>
              </div>

              {!isFlowPublishable && (
                <button
                  type="button"
                  className="valid-pill err clickable"
                  title="Show the issues that block publishing"
                  onClick={() => setPublishErrorOpen(true)}
                >
                  <IconAlert size={13} />
                  <span className="tabular">
                    {totalPublishIssues} {totalPublishIssues === 1 ? 'issue' : 'issues'}
                  </span>
                </button>
              )}

              <button
                type="button"
                className="icon-btn preview-btn"
                aria-pressed={interactive}
                aria-label={interactive ? `Stop preview (${formatShortcut('mod+enter')})` : `Preview flow (${formatShortcut('mod+enter')})`}
                title={interactive ? 'Stop preview' : 'Preview flow'}
                onClick={togglePreview}
              >
                <IconPlay size={13} />
              </button>

          <SharePopover />
          <PublishPopover
            placement={flow.placement}
            variantId={flow.variantId}
            placements={placements}
            installs={sdkInstalls}
            targets={targets}
            issueCount={isFlowPublishable ? 0 : Math.max(1, totalPublishIssues)}
            unreadable={unreadable}
            publishing={publishing}
            flowUrl={`${PUBLIC_API_URL}/v1/flows/${encodeURIComponent(flow.placement)}`}
            onOpen={() => {
              refreshPlacements();
              refreshSdkStatus();
            }}
            onPublish={publishOta}
            onShowIssues={() => setPublishErrorOpen(true)}
            onShowText={({ screenId, blockId, mode }) => {
              setPage('studio');
              setCanvasView('single');
              setInteractive(false);
              setPreviewColorMode(mode);
              setSelectedScreenId(screenId);
              setSelection(blockId ? { kind: 'block', blockId } : { kind: 'frame' });
            }}
          />
        </div>
      </header>
      )}

      {/* Live Toast Region */}
      <div className="toast-slot" aria-live="polite" aria-atomic="true">
        {toast.msg && (
          <div className={`toast ${toast.kind}`} role="status">
            <span>{toast.msg}</span>
            <div className="toast-actions">
              {toast.kind === 'undo' && (
                <button
                  type="button"
                  className="toast-undo-btn"
                  onClick={() => {
                    undo();
                    setToast({ kind: 'idle', msg: '' });
                  }}
                >
                  Undo
                </button>
              )}
              {toast.flow && (
                <button
                  type="button"
                  className="toast-undo-btn"
                  onClick={() => {
                    setChoosingFor(toast.flow ?? null);
                    setToast({ kind: 'idle', msg: '' });
                  }}
                >
                  Add to a campaign
                </button>
              )}
              <button
                type="button"
                className="toast-close-btn"
                aria-label="Dismiss notification"
                onClick={() => setToast({ kind: 'idle', msg: '' })}
              >
                ✕
              </button>
            </div>
          </div>
        )}
      </div>

      {choosingFor && (
        <LazyBoundary label="Campaigns">
          <ChooseCampaign name={choosingFor.name} onChoose={(campaign) => addToCampaign(campaign, choosingFor.draftId)} onClose={() => setChoosingFor(null)} />
        </LazyBoundary>
      )}

      {/* Main View: Templates Hub, MCP Showcase, OR 3-Pane Studio */}
      {page === 'overview' ? (
        <LazyBoundary label="Overview">
          <OverviewPage beforeLoad={flushDraft} connected={sdkStatusLoaded ? sdkInstalls.length > 0 : null} onNavigate={navigate} onOpenDraft={openDraft} />
        </LazyBoundary>
      ) : page === 'home' ? (
        <LazyBoundary label="Flows">
        <FlowsPage
          openDraftId={draftId}
          beforeLoad={flushDraft}
          onContinueEditing={() => setPage('studio')}
          onOpenDraft={openDraft}
          onOpenTemplates={() => navigate({ page: 'templates' })}
          onAddToCampaign={addToCampaign}
          onChanged={refreshPlacements}
        />
        </LazyBoundary>
      ) : page === 'templates' ? (
        <LazyBoundary label="Templates">
        <TemplatesPage
          onUseTemplate={handleUseAppTemplate}
          onStartBlank={handleStartBlankFlow}
          onContinueEditing={() => setPage('studio')}
        />
        </LazyBoundary>
      ) : page === 'connect' ? (
        <ConnectPage
          placement={flow.placement}
          installs={sdkInstalls}
          statusLoaded={sdkStatusLoaded}
          liveConnected={mcpLiveConnected}
          onRefresh={refreshSdkStatus}
        />
      ) : page === 'tests' ? (
        <LazyBoundary label="Campaigns">
          <CampaignsPage
            view={campaignView}
            onView={(next) => navigate({ page: 'tests', ...next })}
            beforeLoad={flushDraft}
            onOpenDraft={openDraft}
            onChanged={refreshPlacements}
            adding={addingDraft}
            onAdding={() => setAddingDraft(null)}
          />
        </LazyBoundary>
      ) : page === 'analytics' ? (
        <LazyBoundary label="Analytics">
          <AnalyticsPage chart={chart} placement={flow.placement} onOpenConnect={() => setPage('connect')} />
        </LazyBoundary>
      ) : page === 'settings' ? (
        <LazyBoundary label="Settings">
          <SettingsPage section={settingsSection} installs={sdkInstalls} />
        </LazyBoundary>
      ) : page === 'mcp' ? (
        <LazyBoundary label="MCP">
        <McpPage
          flow={flow}
          selectedScreenId={selectedScreen.id}
          colorMode={previewColorMode}
          mcpLiveConnected={mcpLiveConnected}
          activity={mcpActivity}
          canUndo={history.past.length > 0}
          onSelectScreen={(id) => {
            setSelectedScreenId(id);
            const target = flow.screens.find((s) => s.id === id);
            setSelection(
              target?.blocks[0] ? { kind: 'block', blockId: target.blocks[0].id } : { kind: 'frame' },
            );
          }}
          onExecuteTool={handleExecuteMcpTool}
          onUndo={undo}
          onOpenStudio={() => setPage('studio')}
        />
        </LazyBoundary>
      ) : (
      <main
        id="studio-main"
        ref={workspaceRef}
        className={`workspace${panelsHidden ? ' panels-hidden' : ''}`}
        style={
          {
            '--shell-left-w': `${panelWidths.left}px`,
            '--shell-right-w': `${panelWidths.right}px`,
          } as React.CSSProperties
        }
      >
        {!panelsHidden && (
          <>
            <PanelResizer
              side="left"
              width={panelWidths.left}
              targetRef={workspaceRef}
              onCommit={(w) => commitPanelWidth('left', w)}
            />
            <PanelResizer
              side="right"
              width={panelWidths.right}
              targetRef={workspaceRef}
              onCommit={(w) => commitPanelWidth('right', w)}
            />
          </>
        )}
        {/* Left panel: Screens / Layers / Assets tabs with search (DESIGN.md → Studio UX v2) */}
        <nav className="pane left-pane" aria-label="Screens, layers and assets">
          <div
            className="left-tabs"
            role="tablist"
            aria-label="Left panel"
            onKeyDown={(e) => {
              if (e.key !== 'ArrowLeft' && e.key !== 'ArrowRight') return;
              const order: LeftTab[] = ['screens', 'layers', 'assets'];
              const next = order[(order.indexOf(leftTab) + (e.key === 'ArrowRight' ? 1 : 2)) % 3]!;
              setLeftTab(next);
              document.getElementById(`left-tab-${next}`)?.focus();
            }}
          >
            {(['screens', 'layers', 'assets'] as const).map((tab) => (
              <button
                key={tab}
                id={`left-tab-${tab}`}
                type="button"
                role="tab"
                aria-selected={leftTab === tab}
                aria-controls="left-tabpanel"
                tabIndex={leftTab === tab ? 0 : -1}
                className="left-tab"
                onClick={() => setLeftTab(tab)}
              >
                {tab === 'screens' ? 'Screens' : tab === 'layers' ? 'Layers' : 'Assets'}
              </button>
            ))}
          </div>
          <label className="left-search">
            <svg width="13" height="13" viewBox="0 0 16 16" aria-hidden="true">
              <circle cx="7" cy="7" r="4.75" fill="none" stroke="currentColor" strokeWidth="1.5" />
              <path d="M10.5 10.5L14 14" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" />
            </svg>
            <input
              type="search"
              value={leftQuery}
              placeholder={`Search ${leftTab}…`}
              aria-label={`Search ${leftTab}`}
              autoComplete="off"
              spellCheck={false}
              onChange={(e) => setLeftQuery(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Escape' && leftQuery) {
                  e.stopPropagation();
                  setLeftQuery('');
                }
              }}
            />
          </label>

          <div id="left-tabpanel" className="left-tabpanel" role="tabpanel" aria-labelledby={`left-tab-${leftTab}`}>
          {leftTab === 'screens' && (
          <div className="left-section">
            <div className="pane-header">
              <h2 className="pane-title">
                Flow <span className="count-badge tabular">{flow.screens.length}</span>
              </h2>
              <button
                type="button"
                className="add-header-btn"
                onClick={() => setAddScreenModalOpen(true)}
              >
                <IconPlus size={12} />
                <span>Screen</span>
              </button>
            </div>

            {leftQuery && !flow.screens.some((s) => matchesQuery(s.name, leftQuery)) && (
              <p className="left-empty">No screens match “{leftQuery}”.</p>
            )}
            <ul className="screen-list">
              {flow.screens.map((s, index) => {
                if (leftQuery && !matchesQuery(s.name, leftQuery)) return null;
                const isSelected = s.id === selectedScreen.id;
                const hasBranch = s.next.some((r) => Boolean(r.when));
                const hasLightOv = hasScreenModeOverrides(s, 'light');
                const hasDarkOv = hasScreenModeOverrides(s, 'dark');
                return (
                  <li key={s.id} className={`screen-row ${isSelected ? 'selected' : ''}`}>
                    <button
                      type="button"
                      className="screen-select-btn"
                      aria-current={isSelected ? 'true' : undefined}
                      title="Double-click to see its layers"
                      onDoubleClick={() => setLeftTab('layers')}
                      onClick={() => {
                        setInteractive(false);
                        setSelectedScreenId(s.id);
                        setSelection(
                          s.blocks[0]
                            ? { kind: 'block', blockId: s.blocks[0].id }
                            : { kind: 'frame' },
                        );
                      }}
                    >
                      <span className="screen-idx tabular">{index + 1}</span>
                      <span className="screen-info">
                        <span className="screen-name">{s.name}</span>
                        <span className="screen-meta">
                          <span>{s.blocks.length} layers</span>
                          {hasBranch && (
                            <span className="branch-pill">
                              <IconBranch size={11} /> Branch
                            </span>
                          )}
                          {(hasLightOv || hasDarkOv) && (
                            <span
                              className="sidebar-mode-badges"
                              title={`Mode overrides: ${[hasLightOv && 'Light', hasDarkOv && 'Dark'].filter(Boolean).join(' & ')}`}
                            >
                              {hasLightOv && <span className="sidebar-mode-badge light">☀</span>}
                              {hasDarkOv && <span className="sidebar-mode-badge dark">☾</span>}
                            </span>
                          )}
                        </span>
                      </span>
                    </button>

                    <div className="screen-row-actions">
                      <button
                        type="button"
                        className="mini-icon-btn"
                        aria-label={`Move ${s.name} up`}
                        disabled={index === 0}
                        onClick={() => moveScreen(index, -1)}
                      >
                        <IconChevronUp size={13} />
                      </button>
                      <button
                        type="button"
                        className="mini-icon-btn"
                        aria-label={`Move ${s.name} down`}
                        disabled={index === flow.screens.length - 1}
                        onClick={() => moveScreen(index, 1)}
                      >
                        <IconChevronDown size={13} />
                      </button>
                      <button
                        type="button"
                        className="mini-icon-btn"
                        aria-label={`Duplicate ${s.name}`}
                        onClick={() => duplicateScreen(s)}
                      >
                        <IconCopy size={12} />
                      </button>
                      {flow.screens.length > 1 && (
                        <button
                          type="button"
                          className="mini-icon-btn danger"
                          aria-label={`Delete ${s.name}`}
                          onClick={() => setPendingDelete(s)}
                        >
                          <IconTrash size={12} />
                        </button>
                      )}
                    </div>
                  </li>
                );
              })}
            </ul>
          </div>

          )}

          {/* Layers of the selected screen, grouped by region (Header / Page / Footer) */}
          {leftTab === 'layers' && (
          <div className="left-section">
            <div className="pane-header">
              <h2 className="pane-title">
                <span className="left-section-screen">{selectedScreen.name}</span>{' '}
                <span className="count-badge tabular">{selectedScreen.blocks.length}</span>
              </h2>
              <button
                type="button"
                className="add-header-btn accent"
                onClick={() => openInsertPanel()}
              >
                <IconPlus size={12} />
                <span>Element</span>
              </button>
            </div>

            {(() => {
              const indexedBlocks = selectedScreen.blocks
                .map((block, idx) => ({ block, idx }))
                .filter(({ block }) => !leftQuery || matchesQuery(getBlockDisplayName(block), leftQuery));
              const showHeaderRow = !leftQuery || matchesQuery('Header & Progress', leftQuery);
              const showCtaRow = !leftQuery || matchesQuery(`Footer CTA ${selectedScreen.ctaLabel}`, leftQuery);
              const headerLayers = indexedBlocks.filter(({ block }) => block.slot === 'header');
              const bodyLayers = indexedBlocks.filter(
                ({ block }) => !block.slot || block.slot === 'body',
              );
              const footerLayers = indexedBlocks.filter(({ block }) => block.slot === 'footer');

              const renderBlockRow = ({ block, idx }: { block: Block; idx: number }) => {
                const isSelected =
                  selection.kind === 'block' && selection.blockId === block.id;
                const hasLightOv = hasBlockModeOverrides(block, 'light');
                const hasDarkOv = hasBlockModeOverrides(block, 'dark');
                const pinTag =
                  (!block.slot || block.slot === 'body') &&
                  block.layout?.verticalAlign &&
                  block.layout.verticalAlign !== 'flow'
                    ? block.layout.verticalAlign
                    : null;
                return (
                  <li
                    key={block.id}
                    className={`layer-row ${isSelected ? 'selected' : ''}`}
                    onContextMenu={(e) => {
                      e.preventDefault();
                      handleSelectTarget({ kind: 'block', blockId: block.id });
                      setElementMenu({ blockId: block.id, x: e.clientX, y: e.clientY });
                    }}
                  >
                    <button
                      type="button"
                      className="layer-item"
                      onClick={() => handleSelectTarget({ kind: 'block', blockId: block.id })}
                    >
                      <span className="layer-icon-wrap">
                        {block.type === 'spacer' && block.shape ? <ShapeIcon kind={block.shape.kind} /> : <ElementIcon kind={block.type} size={18} />}
                      </span>
                      <span className="layer-label">{getBlockDisplayName(block)}</span>
                      {pinTag && (
                        <span className="layer-pin-tag" title={`Pinned to page ${pinTag}`}>
                          {pinTag}
                        </span>
                      )}
                      {(hasLightOv || hasDarkOv) && (
                        <span
                          className="sidebar-mode-badges"
                          title={`Mode overrides: ${[hasLightOv && 'Light', hasDarkOv && 'Dark'].filter(Boolean).join(' & ')}`}
                        >
                          {hasLightOv && <span className="sidebar-mode-badge light">☀</span>}
                          {hasDarkOv && <span className="sidebar-mode-badge dark">☾</span>}
                        </span>
                      )}
                    </button>
                    <div className="layer-mini-btns">
                      <button
                        type="button"
                        className="mini-icon-btn"
                        aria-label={`Move layer ${idx + 1} up`}
                        disabled={idx === 0}
                        onClick={() => moveBlock(block.id, -1)}
                      >
                        <IconChevronUp size={12} />
                      </button>
                      <button
                        type="button"
                        className="mini-icon-btn"
                        aria-label={`Move layer ${idx + 1} down`}
                        disabled={idx === selectedScreen.blocks.length - 1}
                        onClick={() => moveBlock(block.id, 1)}
                      >
                        <IconChevronDown size={12} />
                      </button>
                      {selectedScreen.blocks.length > 1 && (
                        <button
                          type="button"
                          className="mini-icon-btn danger"
                          aria-label={`Delete layer ${idx + 1}`}
                          onClick={() => deleteBlock(block.id)}
                        >
                          <IconTrash size={11} />
                        </button>
                      )}
                    </div>
                  </li>
                );
              };

              return (
                <ul className="layer-list" aria-label={`Layers on ${selectedScreen.name}`}>
                  {/* HEADER REGION */}
                  <li className="layer-region-header">
                    <span>Header</span>
                    <button
                      type="button"
                      className="layer-region-add-btn"
                      title="Add element to Header Bar"
                      aria-label="Add element to Header"
                      onClick={() => openInsertPanel('header')}
                    >
                      <IconPlus size={11} />
                    </button>
                  </li>
                  {showHeaderRow && (
                  <li>
                    <button
                      type="button"
                      className={`layer-item ${selection.kind === 'header' ? 'selected' : ''}`}
                      onClick={() => handleSelectTarget({ kind: 'header' })}
                    >
                      <span className="layer-icon-wrap">
                        <ElementIcon kind="header" size={18} />
                      </span>
                      <span className="layer-label">Header &amp; Progress</span>
                    </button>
                  </li>
                  )}
                  {headerLayers.map(renderBlockRow)}

                  {/* PAGE CONTENT REGION */}
                  <li className="layer-region-header">
                    <span>Page Content</span>
                    <button
                      type="button"
                      className="layer-region-add-btn"
                      title="Add element to Page Content"
                      aria-label="Add element to Page Content"
                      onClick={() => openInsertPanel('body_flow')}
                    >
                      <IconPlus size={11} />
                    </button>
                  </li>
                  {bodyLayers.map(renderBlockRow)}

                  {/* FOOTER REGION */}
                  <li className="layer-region-header">
                    <span>Footer</span>
                    <button
                      type="button"
                      className="layer-region-add-btn"
                      title="Add element to Footer Dock"
                      aria-label="Add element to Footer"
                      onClick={() => openInsertPanel('footer')}
                    >
                      <IconPlus size={11} />
                    </button>
                  </li>
                  {footerLayers.map(renderBlockRow)}
                  {!selectedScreen.hideCta && showCtaRow && (
                    <li>
                      <button
                        type="button"
                        className={`layer-item ${selection.kind === 'cta' ? 'selected' : ''}`}
                        onClick={() => handleSelectTarget({ kind: 'cta' })}
                      >
                        <span className="layer-icon-wrap">
                          <ElementIcon kind="cta" size={18} />
                        </span>
                        <span className="layer-label">Footer CTA · {selectedScreen.ctaLabel}</span>
                      </button>
                    </li>
                  )}
                </ul>
              );
            })()}

            <div className="add-screen-footer">
              <button
                type="button"
                className="add-gallery-cta"
                onClick={() => openInsertPanel()}
              >
                <IconPlus size={13} />
                <span>Add Element to Screen…</span>
              </button>
            </div>
          </div>
          )}

          {leftTab === 'assets' && (
            <AssetsPanel
              flow={flow}
              colorMode={previewColorMode}
              query={leftQuery}
              savedStyles={savedColorStyles}
              onDeleteStyle={handleDeleteColorStyle}
              onAddBrandAsset={(asset) => {
                setCanvasView('single');
                handleAddElement(brandBlock(asset), 'body_flow');
              }}
              onBrandBackground={(asset) => {
                setCanvasView('single');
                setInteractive(false);
                updateSelectedScreen((s) => ({ ...s, backgroundMedia: brandBackground(asset, s.backgroundMedia) }));
                setSelection({ kind: 'frame' });
              }}
              onSelectMedia={(asset) => {
                setInteractive(false);
                setCanvasView('single');
                setSelectedScreenId(asset.screenId);
                setSelection(asset.blockId ? { kind: 'block', blockId: asset.blockId } : { kind: 'frame' });
              }}
              onCopyColor={(label, value) => {
                if (!navigator.clipboard) {
                  setToast({ kind: 'err', msg: `Couldn’t copy. ${label} is ${value}.` });
                  return;
                }
                void navigator.clipboard
                  .writeText(value)
                  .then(() => setToast({ kind: 'ok', msg: `Copied ${label} ${value}.` }))
                  .catch(() => setToast({ kind: 'err', msg: `Couldn’t copy. ${label} is ${value}.` }));
              }}
            />
          )}
          </div>
        </nav>

        {insertOpen && canvasView === 'single' && !interactive && (
          <InsertPanel
            theme={resolveFlowTheme(flow, previewColorMode)}
            category={insertCategory}
            onCategory={setInsertCategory}
            placement={insertPlacement}
            onPlacement={setInsertPlacement}
            onInsert={handleAddElement}
            onClose={() => setInsertOpen(false)}
          />
        )}

        {/* Center Pane */}
        <section className={`center-column${outputOpen ? ' has-output' : ''}`} aria-label="Interactive Canvas">
          <div className="canvas-toolbar" role="toolbar" aria-label="Device & Zoom Controls">
            <div className="toolbar-group" role="group" aria-label="Operating System">
              <button
                type="button"
                className={`tool-btn ${platform === 'ios' ? 'active' : ''}`}
                aria-pressed={platform === 'ios'}
                onClick={() => handlePlatformChange('ios')}
              >
                <IconApple size={13} />
                <span>iOS</span>
              </button>
              <button
                type="button"
                className={`tool-btn ${platform === 'android' ? 'active' : ''}`}
                aria-pressed={platform === 'android'}
                onClick={() => handlePlatformChange('android')}
              >
                <IconAndroid size={13} />
                <span>Android</span>
              </button>
            </div>

            <div className="device-select-wrap">
              <label htmlFor="device-preset" className="sr-only">
                Device Size
              </label>
              <select
                id="device-preset"
                className="device-select"
                value={device.id}
                onChange={(e) => setDeviceId(e.target.value)}
              >
                {platformDevices.map((preset) => (
                  <option key={preset.id} value={preset.id}>
                    {preset.label} ({preset.width} × {preset.height})
                  </option>
                ))}
              </select>
            </div>

            {canvasView === 'single' && interactive && (
              <button
                type="button"
                className="tool-btn"
                onClick={() => setResetSignal((n) => n + 1)}
              >
                <IconRotate size={13} />
                <span>Restart</span>
              </button>
            )}

            <button
              type="button"
              className="tool-btn output-toggle"
              aria-expanded={outputOpen}
              title="What your app gets from this flow"
              onClick={() => setOutputOpen(!outputOpen)}
            >
              <IconBraces size={13} />
              <span>Output</span>
            </button>
          </div>

          <CanvasViewBar
            canvasView={canvasView}
            onCanvasViewChange={(view) => {
              setCanvasView(view);
              if (view === 'map') setInteractive(false);
            }}
            colorMode={previewColorMode}
            onColorModeChange={handleToolbarColorModeChange}
            showGrid={showGrid}
            onShowGridChange={(show) => {
              setShowGrid(show);
              saveShowGrid(show);
            }}
            zoom={zoom}
            zoomMin={ZOOM_MIN}
            zoomMax={ZOOM_MAX}
            onZoomBy={zoomBy}
            onZoomReset={() => setZoom(ZOOM_FIT)}
          />

          {canvasView === 'single' ? (
            <div ref={singleStageRef} className="center-stage">
              <div className="device-frame-stack">
                <DeviceFrameHeader
                  screenName={selectedScreen.name}
                  device={device}
                  widthPx={Math.round((device.width + 24) * zoom)}
                  interactive={interactive}
                  frameSelected={!interactive && selection.kind === 'frame'}
                  onTogglePreview={togglePreview}
                  onSelectFrame={() => {
                    setInteractive(false);
                    setSelection({ kind: 'frame' });
                  }}
                  onAddElement={() => {
                    setInteractive(false);
                    openInsertPanel();
                  }}
                />
                <PhonePreview
                  flow={flow}
                  device={device}
                  scale={zoom}
                  colorMode={previewColorMode}
                  onColorModeChange={setPreviewColorMode}
                  editModeScope={editModeScope}
                  selectedScreenId={selectedScreen.id}
                  interactive={interactive}
                  resetSignal={resetSignal}
                  animationReplayKey={animationReplayKey}
                  playRequest={playRequest}
                  selection={selection}
                  onSelectTarget={handleSelectTarget}
                  onDragStart={pushHistorySnapshot}
                  onDragOffset={handleDragOffset}
                  onDragCommit={handleDragCommit}
                  onNudgeTarget={handleNudgeTarget}
                  dragPositionBus={dragPositionBusRef.current}
                  previewRun={previewRunRef.current}
                  showGrid={showGrid}
                  shapeTool={shapeTool}
                  onDrawShape={handleDrawShape}
                  onChangeElement={handleChangeElement}
                  onElementMenu={(blockId, at) => setElementMenu({ blockId, ...at })}
                  onSelectScreen={setSelectedScreenId}
                />
              </div>
            </div>
          ) : (
            <FlowCanvas
              flow={flow}
              device={device}
              colorMode={previewColorMode}
              selectedScreenId={selectedScreen.id}
              graphIssues={graphIssues}
              onSelectScreen={(id) => {
                setSelectedScreenId(id);
                setSelection({ kind: 'frame' });
              }}
              onOpenSingleView={(id) => {
                setSelectedScreenId(id);
                setSelection({ kind: 'frame' });
                setCanvasView('single');
              }}
              onPreviewScreen={(id) => {
                setSelectedScreenId(id);
                setSelection({ kind: 'frame' });
                setCanvasView('single');
                setInteractive(true);
                setResetSignal((n) => n + 1);
              }}
              onAddElementToScreen={(id) => {
                setSelectedScreenId(id);
                setCanvasView('single');
                setInteractive(false);
                openInsertPanel();
              }}
              onMoveNodesStart={pushHistorySnapshot}
              onMoveScreenNodes={handleMoveFlowNodes}
              onResetLayout={handleResetFlowLayout}
              onDuplicateScreen={handleDuplicateScreenFromMap}
              onInsertScreenOnEdge={handleInsertScreenOnEdge}
              onBreakEdge={handleBreakEdge}
              onConnectEdge={handleConnectEdge}
              onShowIssues={() => setPublishErrorOpen(true)}
              onAddNote={handleAddStickyNote}
              onUpdateNote={handleUpdateStickyNote}
              onMoveNoteStart={pushHistorySnapshot}
              onMoveNote={handleMoveStickyNote}
              onResizeNote={handleResizeStickyNote}
              onDeleteNote={handleDeleteStickyNote}
            />
          )}

          {outputOpen && (
            <LazyBoundary label="Output">
              <FlowOutputPanel
                flow={flow}
                placement={usedIn?.length === 1 ? usedIn[0]!.placement : flow.placement}
                previewRun={previewRunRef.current}
                onPreview={() => {
                  if (!interactive) togglePreview();
                }}
                onSelectBlock={(screenId, blockId) => {
                  setInteractive(false);
                  setCanvasView('single');
                  setSelectedScreenId(screenId);
                  setSelection({ kind: 'block', blockId });
                }}
                onClose={() => setOutputOpen(false)}
              />
            </LazyBoundary>
          )}
        </section>

        {/* Right Pane: Figma-Style Inspector */}
        <Inspector
          flow={flow}
          screen={selectedScreen}
          tab={tab}
          selection={selection}
          colorMode={previewColorMode}
          editModeScope={editModeScope}
          onChangeColorMode={handleThemeColorModeChange}
          onChangeEditModeScope={handleChangeEditModeScope}
          onSelectTarget={handleSelectTarget}
          onChangeTab={(next) => {
            setAgentOpen(false);
            setTab(next);
          }}
          agentTab={
            agentStatus
              ? {
                  active: agentOpen,
                  onSelect: () => setAgentOpen(true),
                  panel: (
                    <AgentPanel
                      key={draftId ?? 'none'}
                      draftId={draftId}
                      status={agentStatus}
                      live={mcpLiveConnected}
                      turns={agentTurnHooks as AgentTurnHooks<unknown>}
                      onTurnFinished={refreshAgentStatus}
                      canPublish={isFlowPublishable}
                      publishing={publishing}
                      onPublish={() => void publishOta()}
                      selectedScreenId={selectedScreen.id}
                      screens={flow.screens.map((s) => ({ id: s.id, name: s.name }))}
                      onSelectScreen={(screenId) => {
                        setInteractive(false);
                        setSelectedScreenId(screenId);
                        const target = flowRef.current.screens.find((s) => s.id === screenId);
                        setSelection(
                          target?.blocks[0]
                            ? { kind: 'block', blockId: target.blocks[0].id }
                            : { kind: 'frame' },
                        );
                      }}
                    />
                  ),
                }
              : undefined
          }
          onUpdateScreen={updateSelectedScreen}
          onResetModeOverrides={handleResetModeOverrides}
          onCopyModeOverrides={handleCopyModeOverrides}
          onUpdateTheme={handleUpdateTheme}
          onUpdateCalculations={handleUpdateCalculations}
          onAutoDeriveOppositeTheme={handleAutoDeriveOppositeTheme}
          onMoveBlock={moveBlock}
          onMoveLayer={handleMoveLayer}
          onDuplicateBlock={duplicateBlock}
          onDeleteBlock={deleteBlock}
          onOpenAddElement={openInsertPanel}
          onReplayAnimations={() => setAnimationReplayKey((n) => n + 1)}
          onPlayInteraction={(id) => setPlayRequest((last) => ({ id, run: (last?.run ?? 0) + 1 }))}
          savedColorStyles={savedColorStyles}
          onSaveColorStyle={handleSaveColorStyle}
          onDeleteColorStyle={handleDeleteColorStyle}
          dragPositionBus={dragPositionBusRef.current}
        />
      </main>
      )}

      {/* Modals */}
      <AddScreenModal
        open={addScreenModalOpen}
        contextHint={
          pendingInsertEdge
            ? `Inserting between “${
                flow.screens.find((s) => s.id === pendingInsertEdge.sourceScreenId)?.name ?? 'Screen'
              }” → “${
                pendingInsertEdge.targetId === COMPLETE_TARGET
                  ? 'Finish'
                  : flow.screens.find((s) => s.id === pendingInsertEdge.targetId)?.name ?? 'Screen'
              }”.`
            : undefined
        }
        onClose={() => {
          setAddScreenModalOpen(false);
          setPendingInsertEdge(null);
        }}
        onSelect={handleAddScreen}
      />

      <div className="sr-only" role="status">{added}</div>
      {elementMenu && (
        <ContextMenu label="Element" at={elementMenu} items={menuFor(elementMenu.blockId)} onClose={() => setElementMenu(null)} />
      )}
      <CommandPalette open={paletteOpen} commands={commands} onClose={() => setPaletteOpen(false)} />
      <ConfirmDeleteModal
        screen={pendingDelete}
        referencingCount={referencingCount}
        onCancel={() => setPendingDelete(null)}
        onConfirm={confirmDeleteScreen}
      />

      <PublishErrorModal
        open={publishErrorOpen}
        graphIssues={graphIssues}
        schemaErrors={schemaErrors}
        isFlowMapOpen={page === 'studio' && canvasView === 'map'}
        onClose={() => setPublishErrorOpen(false)}
        onOpenFlowMap={() => {
          setPage('studio');
          setCanvasView('map');
          setInteractive(false);
        }}
        onFocusScreen={(screenId) => {
          setPage('studio');
          setCanvasView('map');
          setInteractive(false);
          setSelectedScreenId(screenId);
          setSelection({ kind: 'frame' });
        }}
      />
    </div>
  );
}
