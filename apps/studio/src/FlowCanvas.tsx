import React, { memo, useEffect, useMemo, useRef, useState } from 'react';
import {
  COMPLETE_TARGET,
  getScreenOutgoingTransitions,
  type ColorMode,
  type Flow,
  type FlowGraphIssue,
  type Screen,
  type StickyNote,
} from '@kopees/core';
import type { DevicePreset } from './devices';
import {
  IconAlert,
  IconCopy,
  IconCursor,
  IconHand,
  IconPlay,
  IconPlus,
  IconRotate,
  IconTrash,
  IconUnlink,
} from './icons';
import { StillContext } from './MotionPicture';
import { PhonePreview } from './PhonePreview';

export interface FlowMapEdgeContext {
  sourceScreenId: string;
  targetId: string;
  ruleIndex?: number;
  isImplicitLinear: boolean;
  isConditional: boolean;
  midX: number;
  midY: number;
}

interface FlowCanvasProps {
  flow: Flow;
  device: DevicePreset;
  colorMode: ColorMode;
  selectedScreenId: string;
  graphIssues: FlowGraphIssue[];
  onSelectScreen: (screenId: string) => void;
  onOpenSingleView: (screenId: string) => void;
  onPreviewScreen?: (screenId: string) => void;
  onAddElementToScreen?: (screenId: string) => void;
  onMoveNodesStart: () => void;
  onMoveScreenNodes: (
    screenUpdates: Array<{ screenId: string; x: number; y: number }>,
    noteUpdates?: Array<{ noteId: string; x: number; y: number }>,
  ) => void;
  onResetLayout: () => void;
  onDuplicateScreen: (screen: Screen, canvasPos: { x: number; y: number }) => void;
  onInsertScreenOnEdge: (edge: FlowMapEdgeContext) => void;
  onBreakEdge: (edge: FlowMapEdgeContext) => void;
  onConnectEdge: (sourceScreenId: string, targetId: string) => void;
  onShowIssues?: () => void;
  onAddNote: (note: StickyNote) => void;
  onUpdateNote: (noteId: string, updater: (n: StickyNote) => StickyNote) => void;
  onMoveNoteStart: () => void;
  onMoveNote: (noteId: string, x: number, y: number) => void;
  onResizeNote: (noteId: string, width: number, height: number) => void;
  onDeleteNote: (noteId: string) => void;
}

interface PositionedNode {
  screen: Screen;
  x: number;
  y: number;
}

interface EdgePath {
  id: string;
  sourceScreenId: string;
  targetId: string;
  ruleIndex?: number;
  isImplicitLinear: boolean;
  fromX: number;
  fromY: number;
  toX: number;
  toY: number;
  midX: number;
  midY: number;
  label?: string;
  isConditional: boolean;
}

interface MarqueeRect {
  startX: number;
  startY: number;
  currX: number;
  currY: number;
  startWorldX: number;
  startWorldY: number;
  currWorldX: number;
  currWorldY: number;
  additive: boolean;
  initialScreenIds: Set<string>;
  initialNoteIds: Set<string>;
}

interface WireDragState {
  sourceScreenId: string;
  fromX: number;
  fromY: number;
  toX: number;
  toY: number;
  hoverTargetId: string | null;
}

type CanvasTool = 'select' | 'pan';

const CARD_SCALE = 0.56;
const HEADER_OFFSET_Y = 40;
const FRAME_BORDER_PAD = 12;
const TERMINAL_W = 168;
const TERMINAL_H = 90;

const NOTE_COLORS: Array<{ id: StickyNote['color']; label: string; swatch: string }> = [
  { id: 'yellow', label: 'Yellow', swatch: '#FDE047' },
  { id: 'green', label: 'Mint Green', swatch: '#86EFAC' },
  { id: 'blue', label: 'Sky Blue', swatch: '#93C5FD' },
  { id: 'pink', label: 'Rose Pink', swatch: '#F9A8D4' },
];

function rectsIntersect(
  ax1: number,
  ay1: number,
  ax2: number,
  ay2: number,
  bx1: number,
  by1: number,
  bx2: number,
  by2: number,
): boolean {
  return ax1 <= bx2 && ax2 >= bx1 && ay1 <= by2 && ay2 >= by1;
}

export const FlowCanvas = memo(function FlowCanvas({
  flow,
  device,
  colorMode,
  selectedScreenId,
  graphIssues,
  onSelectScreen,
  onOpenSingleView,
  onPreviewScreen,
  onAddElementToScreen,
  onMoveNodesStart,
  onMoveScreenNodes,
  onResetLayout,
  onDuplicateScreen,
  onInsertScreenOnEdge,
  onBreakEdge,
  onConnectEdge,
  onShowIssues,
  onAddNote,
  onUpdateNote,
  onMoveNoteStart,
  onMoveNote,
  onResizeNote,
  onDeleteNote,
}: FlowCanvasProps) {
  const viewportRef = useRef<HTMLDivElement>(null);
  const [pan, setPan] = useState({ x: 40, y: 64 });
  const [mapZoom, setMapZoom] = useState(0.92);
  const [canvasTool, setCanvasTool] = useState<CanvasTool>('select');
  const [spaceHeld, setSpaceHeld] = useState(false);
  const [isPanning, setIsPanning] = useState(false);
  const [terminalOverride, setTerminalOverride] = useState<{ x: number; y: number } | null>(null);

  const [selectedScreenIds, setSelectedScreenIds] = useState<Set<string>>(
    () => new Set([selectedScreenId]),
  );
  const [selectedNoteIds, setSelectedNoteIds] = useState<Set<string>>(() => new Set());
  const [marquee, setMarquee] = useState<MarqueeRect | null>(null);
  const [wireDrag, setWireDrag] = useState<WireDragState | null>(null);
  const [hoveredEdgeId, setHoveredEdgeId] = useState<string | null>(null);

  const hoverCloseTimerRef = useRef<number | null>(null);
  const panDragRef = useRef<{ x: number; y: number; panX: number; panY: number } | null>(null);
  const marqueeRef = useRef<MarqueeRect | null>(null);
  const wireDragRef = useRef<WireDragState | null>(null);

  const nodeDragRef = useRef<{
    kind: 'screens' | 'note' | 'terminal' | 'note-resize';
    primaryId: string;
    startClientX: number;
    startClientY: number;
    origX: number;
    origY: number;
    groupScreens: Array<{ screenId: string; origX: number; origY: number }>;
    groupNotes: Array<{ noteId: string; origX: number; origY: number }>;
    moved: boolean;
  } | null>(null);

  // Sync primary selected screen when externally changed (unless multi-selecting)
  useEffect(() => {
    setSelectedScreenIds((prev) => {
      if (prev.has(selectedScreenId)) return prev;
      return new Set([selectedScreenId]);
    });
  }, [selectedScreenId]);

  // Prune deleted screens/notes from selection sets
  useEffect(() => {
    const validScreens = new Set(flow.screens.map((s) => s.id));
    setSelectedScreenIds((prev) => {
      const next = new Set([...prev].filter((id) => validScreens.has(id)));
      return next.size === prev.size ? prev : next;
    });
    const validNotes = new Set((flow.notes ?? []).map((n) => n.id));
    setSelectedNoteIds((prev) => {
      const next = new Set([...prev].filter((id) => validNotes.has(id)));
      return next.size === prev.size ? prev : next;
    });
  }, [flow.screens, flow.notes]);

  // Keyboard shortcuts: V (Select), H (Pan), Space (temporary Pan), Escape (clear multi-select)
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      if (
        target &&
        (target.tagName === 'INPUT' ||
          target.tagName === 'TEXTAREA' ||
          target.tagName === 'SELECT')
      ) {
        return;
      }
      if (e.code === 'Space') {
        e.preventDefault();
        setSpaceHeld(true);
      } else if (e.key.toLowerCase() === 'v' && !e.metaKey && !e.ctrlKey) {
        setCanvasTool('select');
      } else if (e.key.toLowerCase() === 'h' && !e.metaKey && !e.ctrlKey) {
        setCanvasTool('pan');
      } else if (e.key === 'Escape') {
        setSelectedScreenIds(new Set());
        setSelectedNoteIds(new Set());
        setWireDrag(null);
        wireDragRef.current = null;
        setMarquee(null);
        marqueeRef.current = null;
      }
    };
    const onKeyUp = (e: KeyboardEvent) => {
      if (e.code === 'Space') {
        setSpaceHeld(false);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('keyup', onKeyUp);
    return () => {
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('keyup', onKeyUp);
    };
  }, []);

  const cardWidth = Math.round((device.width + 24) * CARD_SCALE);
  const cardHeight = Math.round((device.height + 24) * CARD_SCALE);
  const nodeOuterWidth = cardWidth + FRAME_BORDER_PAD;
  const nodeOuterHeight = cardHeight + HEADER_OFFSET_Y + FRAME_BORDER_PAD;
  const portCenterOffsetY = HEADER_OFFSET_Y + Math.round((cardHeight + FRAME_BORDER_PAD) / 2);
  const colGap = 136;
  const rowGap = 92;

  // Non-passive mouse-wheel & trackpad pinch zoom centered on cursor
  useEffect(() => {
    const el = viewportRef.current;
    if (!el) return;
    const onWheel = (e: WheelEvent) => {
      e.preventDefault();
      const rect = el.getBoundingClientRect();
      const pointerX = e.clientX - rect.left;
      const pointerY = e.clientY - rect.top;

      setMapZoom((prevZoom) => {
        const factor = e.deltaY < 0 ? 1.08 : 0.92;
        const nextZoom = Math.max(0.35, Math.min(1.8, Number((prevZoom * factor).toFixed(3))));
        const ratio = nextZoom / prevZoom;
        setPan((prevPan) => ({
          x: pointerX - (pointerX - prevPan.x) * ratio,
          y: pointerY - (pointerY - prevPan.y) * ratio,
        }));
        return nextZoom;
      });
    };
    el.addEventListener('wheel', onWheel, { passive: false });
    return () => el.removeEventListener('wheel', onWheel);
  }, []);

  const issueByScreenId = useMemo(() => {
    const map = new Map<string, FlowGraphIssue[]>();
    for (const issue of graphIssues) {
      if (!issue.screenId) continue;
      const list = map.get(issue.screenId) ?? [];
      list.push(issue);
      map.set(issue.screenId, list);
    }
    return map;
  }, [graphIssues]);

  const { nodes, edges, completeNode } = useMemo(() => {
    const colOf = new Map<string, number>();
    const rowOf = new Map<string, number>();
    const usedSlots = new Set<string>();

    const place = (id: string, preferredCol: number, preferredRow: number) => {
      if (colOf.has(id)) return;
      let r = preferredRow;
      while (usedSlots.has(`${preferredCol}:${r}`)) {
        r += 1;
      }
      colOf.set(id, preferredCol);
      rowOf.set(id, r);
      usedSlots.add(`${preferredCol}:${r}`);
    };

    const queue: Array<{ id: string; col: number; row: number }> = [
      { id: flow.entryScreenId, col: 0, row: 0 },
    ];
    place(flow.entryScreenId, 0, 0);

    const screenById = new Map(flow.screens.map((s) => [s.id, s]));

    while (queue.length > 0) {
      const curr = queue.shift()!;
      const screen = screenById.get(curr.id);
      if (!screen) continue;

      const transitions = getScreenOutgoingTransitions(flow, screen);
      const targets: string[] = [];
      for (const tr of transitions) {
        if (tr.target !== COMPLETE_TARGET && !targets.includes(tr.target)) {
          targets.push(tr.target);
        }
      }

      targets.forEach((targetId, branchIdx) => {
        if (!colOf.has(targetId) && screenById.has(targetId)) {
          place(targetId, curr.col + 1, curr.row + branchIdx);
          queue.push({ id: targetId, col: colOf.get(targetId)!, row: rowOf.get(targetId)! });
        }
      });
    }

    flow.screens.forEach((s, i) => {
      if (!colOf.has(s.id)) place(s.id, i, 1);
    });

    const positioned: PositionedNode[] = flow.screens.map((screen) => {
      const col = colOf.get(screen.id) ?? 0;
      const row = rowOf.get(screen.id) ?? 0;
      const autoX = col * (nodeOuterWidth + colGap);
      const autoY = row * (nodeOuterHeight + rowGap) + 36;
      return {
        screen,
        x: screen.canvasPos?.x ?? autoX,
        y: screen.canvasPos?.y ?? autoY,
      };
    });

    const maxX = Math.max(0, ...positioned.map((n) => n.x));
    const defaultComplete = {
      x: maxX + nodeOuterWidth + colGap,
      y: 36 + portCenterOffsetY - Math.round(TERMINAL_H / 2),
    };
    const finalComplete = terminalOverride ?? defaultComplete;

    const nodeMap = new Map(positioned.map((n) => [n.screen.id, n]));
    const builtEdges: EdgePath[] = [];

    positioned.forEach((node) => {
      const transitions = getScreenOutgoingTransitions(flow, node.screen);
      transitions.forEach((tr, idx) => {
        const isComplete = tr.target === COMPLETE_TARGET;
        const targetNode = isComplete ? null : nodeMap.get(tr.target);
        const toX = isComplete ? finalComplete.x : targetNode?.x;
        const toY = isComplete
          ? finalComplete.y + Math.round(TERMINAL_H / 2)
          : targetNode
            ? targetNode.y + portCenterOffsetY
            : undefined;

        if (toX === undefined || toY === undefined) return;
        const fromX = node.x + nodeOuterWidth;
        const fromY = node.y + portCenterOffsetY;

        builtEdges.push({
          id: `${node.screen.id}->${tr.target}#${tr.ruleIndex ?? 'lin'}-${idx}`,
          sourceScreenId: node.screen.id,
          targetId: tr.target,
          ruleIndex: tr.ruleIndex,
          isImplicitLinear: tr.isImplicitLinear,
          fromX,
          fromY,
          toX,
          toY,
          midX: (fromX + toX) / 2,
          midY: (fromY + toY) / 2,
          label: tr.label,
          isConditional: tr.isConditional,
        });
      });
    });

    return {
      nodes: positioned,
      edges: builtEdges,
      completeNode: finalComplete,
    };
  }, [flow, nodeOuterWidth, nodeOuterHeight, portCenterOffsetY, terminalOverride]);

  const scheduleEdgeHoverClose = (edgeId: string) => {
    if (hoverCloseTimerRef.current) window.clearTimeout(hoverCloseTimerRef.current);
    hoverCloseTimerRef.current = window.setTimeout(() => {
      setHoveredEdgeId((curr) => (curr === edgeId ? null : curr));
    }, 150);
  };

  const keepEdgeHovered = (edgeId: string) => {
    if (hoverCloseTimerRef.current) {
      window.clearTimeout(hoverCloseTimerRef.current);
      hoverCloseTimerRef.current = null;
    }
    setHoveredEdgeId(edgeId);
  };

  const findWireDropTarget = (worldX: number, worldY: number, sourceScreenId: string): string | null => {
    const pad = 26;
    for (const node of nodes) {
      if (node.screen.id === sourceScreenId) continue;
      if (
        worldX >= node.x - pad &&
        worldX <= node.x + nodeOuterWidth + pad &&
        worldY >= node.y - pad &&
        worldY <= node.y + nodeOuterHeight + pad
      ) {
        return node.screen.id;
      }
    }
    if (
      worldX >= completeNode.x - pad &&
      worldX <= completeNode.x + TERMINAL_W + pad &&
      worldY >= completeNode.y - pad &&
      worldY <= completeNode.y + TERMINAL_H + pad
    ) {
      return COMPLETE_TARGET;
    }
    return null;
  };

  const onCanvasPointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    const targetEl = e.target as HTMLElement;
    if (
      targetEl.closest(
        '.flowmap-node, .sticky-note, .flowmap-terminal, .flowmap-hud, .flowmap-edge-actions, .flowmap-port',
      )
    ) {
      return;
    }

    const shouldPan = e.button === 1 || canvasTool === 'pan' || spaceHeld;
    if (shouldPan) {
      e.preventDefault();
      setIsPanning(true);
      panDragRef.current = { x: e.clientX, y: e.clientY, panX: pan.x, panY: pan.y };
      e.currentTarget.setPointerCapture(e.pointerId);
      return;
    }

    if (e.button !== 0) return;

    // Start Marquee Area Selection!
    const rect = viewportRef.current?.getBoundingClientRect();
    if (!rect) return;
    const localX = e.clientX - rect.left;
    const localY = e.clientY - rect.top;
    const worldX = (localX - pan.x) / mapZoom;
    const worldY = (localY - pan.y) / mapZoom;

    const m: MarqueeRect = {
      startX: localX,
      startY: localY,
      currX: localX,
      currY: localY,
      startWorldX: worldX,
      startWorldY: worldY,
      currWorldX: worldX,
      currWorldY: worldY,
      additive: e.shiftKey,
      initialScreenIds: new Set(selectedScreenIds),
      initialNoteIds: new Set(selectedNoteIds),
    };
    marqueeRef.current = m;
    setMarquee(m);
    if (!e.shiftKey) {
      setSelectedScreenIds(new Set());
      setSelectedNoteIds(new Set());
    }
    e.currentTarget.setPointerCapture(e.pointerId);
  };

  const onCanvasPointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    // 1. Canvas Pan
    if (isPanning && panDragRef.current) {
      setPan({
        x: panDragRef.current.panX + (e.clientX - panDragRef.current.x),
        y: panDragRef.current.panY + (e.clientY - panDragRef.current.y),
      });
      return;
    }

    // 2. Live Drag-to-Connect Wire
    if (wireDragRef.current) {
      const rect = viewportRef.current?.getBoundingClientRect();
      if (!rect) return;
      const worldX = (e.clientX - rect.left - pan.x) / mapZoom;
      const worldY = (e.clientY - rect.top - pan.y) / mapZoom;
      const hoverTargetId = findWireDropTarget(worldX, worldY, wireDragRef.current.sourceScreenId);
      const nextWire: WireDragState = {
        ...wireDragRef.current,
        toX: worldX,
        toY: worldY,
        hoverTargetId,
      };
      wireDragRef.current = nextWire;
      setWireDrag(nextWire);
      return;
    }

    // 3. Marquee Box Selection
    if (marqueeRef.current) {
      const rect = viewportRef.current?.getBoundingClientRect();
      if (!rect) return;
      const localX = e.clientX - rect.left;
      const localY = e.clientY - rect.top;
      const worldX = (localX - pan.x) / mapZoom;
      const worldY = (localY - pan.y) / mapZoom;

      const updated: MarqueeRect = {
        ...marqueeRef.current,
        currX: localX,
        currY: localY,
        currWorldX: worldX,
        currWorldY: worldY,
      };
      marqueeRef.current = updated;
      setMarquee(updated);

      const minX = Math.min(updated.startWorldX, updated.currWorldX);
      const maxX = Math.max(updated.startWorldX, updated.currWorldX);
      const minY = Math.min(updated.startWorldY, updated.currWorldY);
      const maxY = Math.max(updated.startWorldY, updated.currWorldY);

      const hitScreens = new Set<string>(updated.additive ? updated.initialScreenIds : []);
      for (const node of nodes) {
        if (
          rectsIntersect(
            minX,
            minY,
            maxX,
            maxY,
            node.x,
            node.y,
            node.x + nodeOuterWidth,
            node.y + nodeOuterHeight,
          )
        ) {
          hitScreens.add(node.screen.id);
        }
      }
      setSelectedScreenIds(hitScreens);

      const hitNotes = new Set<string>(updated.additive ? updated.initialNoteIds : []);
      for (const note of flow.notes ?? []) {
        const nw = note.width ?? 230;
        const nh = note.height ?? 170;
        if (rectsIntersect(minX, minY, maxX, maxY, note.x, note.y, note.x + nw, note.y + nh)) {
          hitNotes.add(note.id);
        }
      }
      setSelectedNoteIds(hitNotes);
      return;
    }

    // 4. Node / Multi-Device / Note Dragging
    if (nodeDragRef.current) {
      const drag = nodeDragRef.current;
      const rawDx = e.clientX - drag.startClientX;
      const rawDy = e.clientY - drag.startClientY;
      if (!drag.moved && Math.hypot(rawDx, rawDy) > 3) {
        drag.moved = true;
        if (drag.kind === 'screens') onMoveNodesStart();
        if (drag.kind === 'note' || drag.kind === 'note-resize') onMoveNoteStart();
      }
      if (!drag.moved) return;

      const dx = Math.round(rawDx / mapZoom);
      const dy = Math.round(rawDy / mapZoom);

      if (drag.kind === 'screens') {
        const screenUpdates = drag.groupScreens.map((item) => ({
          screenId: item.screenId,
          x: item.origX + dx,
          y: item.origY + dy,
        }));
        const noteUpdates = drag.groupNotes.map((item) => ({
          noteId: item.noteId,
          x: item.origX + dx,
          y: item.origY + dy,
        }));
        onMoveScreenNodes(screenUpdates, noteUpdates.length > 0 ? noteUpdates : undefined);
      } else if (drag.kind === 'note') {
        onMoveNote(drag.primaryId, drag.origX + dx, drag.origY + dy);
      } else if (drag.kind === 'note-resize') {
        onResizeNote(
          drag.primaryId,
          Math.max(160, Math.min(520, drag.origX + dx)),
          Math.max(120, Math.min(520, drag.origY + dy)),
        );
      } else if (drag.kind === 'terminal') {
        setTerminalOverride({ x: drag.origX + dx, y: drag.origY + dy });
      }
    }
  };

  const onCanvasPointerUp = (e: React.PointerEvent<HTMLDivElement>) => {
    if (isPanning) {
      setIsPanning(false);
      panDragRef.current = null;
      try {
        e.currentTarget.releasePointerCapture(e.pointerId);
      } catch {
        // Ignore if not captured
      }
    }

    if (wireDragRef.current) {
      const wire = wireDragRef.current;
      wireDragRef.current = null;
      setWireDrag(null);
      try {
        e.currentTarget.releasePointerCapture(e.pointerId);
      } catch {
        // Ignore
      }
      if (wire.hoverTargetId && wire.hoverTargetId !== wire.sourceScreenId) {
        onConnectEdge(wire.sourceScreenId, wire.hoverTargetId);
      }
      return;
    }

    if (marqueeRef.current) {
      const m = marqueeRef.current;
      marqueeRef.current = null;
      setMarquee(null);
      try {
        e.currentTarget.releasePointerCapture(e.pointerId);
      } catch {
        // Ignore
      }
      const dist = Math.hypot(m.currX - m.startX, m.currY - m.startY);
      if (dist >= 4) {
        // Focus first screen in marquee selection in Inspector
        const minX = Math.min(m.startWorldX, m.currWorldX);
        const maxX = Math.max(m.startWorldX, m.currWorldX);
        const minY = Math.min(m.startWorldY, m.currWorldY);
        const maxY = Math.max(m.startWorldY, m.currWorldY);
        const firstHit = nodes.find((node) =>
          rectsIntersect(
            minX,
            minY,
            maxX,
            maxY,
            node.x,
            node.y,
            node.x + nodeOuterWidth,
            node.y + nodeOuterHeight,
          ),
        );
        if (firstHit) onSelectScreen(firstHit.screen.id);
      }
      return;
    }

    if (nodeDragRef.current) {
      const drag = nodeDragRef.current;
      nodeDragRef.current = null;
      if (!drag.moved && drag.kind === 'screens') {
        if (!e.shiftKey) {
          setSelectedScreenIds(new Set([drag.primaryId]));
          setSelectedNoteIds(new Set());
        }
        onSelectScreen(drag.primaryId);
      }
    }
  };

  const startScreenNodeDrag = (e: React.PointerEvent, node: PositionedNode) => {
    if ((e.target as HTMLElement).closest('button, textarea, input, .flowmap-port')) {
      return;
    }
    if (e.button === 1 || canvasTool === 'pan' || spaceHeld) return;
    e.stopPropagation();

    let nextScreenSel: Set<string>;
    let nextNoteSel = selectedNoteIds;

    if (e.shiftKey) {
      nextScreenSel = new Set(selectedScreenIds);
      if (nextScreenSel.has(node.screen.id)) {
        nextScreenSel.delete(node.screen.id);
      } else {
        nextScreenSel.add(node.screen.id);
      }
      setSelectedScreenIds(nextScreenSel);
      if (!nextScreenSel.has(node.screen.id)) {
        return;
      }
    } else if (selectedScreenIds.has(node.screen.id) && selectedScreenIds.size > 1) {
      nextScreenSel = selectedScreenIds;
    } else {
      nextScreenSel = new Set([node.screen.id]);
      nextNoteSel = new Set();
      setSelectedScreenIds(nextScreenSel);
      setSelectedNoteIds(nextNoteSel);
    }

    const groupScreens = nodes
      .filter((n) => nextScreenSel.has(n.screen.id))
      .map((n) => ({ screenId: n.screen.id, origX: n.x, origY: n.y }));

    const groupNotes = (flow.notes ?? [])
      .filter((note) => nextNoteSel.has(note.id))
      .map((note) => ({ noteId: note.id, origX: note.x, origY: note.y }));

    nodeDragRef.current = {
      kind: 'screens',
      primaryId: node.screen.id,
      startClientX: e.clientX,
      startClientY: e.clientY,
      origX: node.x,
      origY: node.y,
      groupScreens,
      groupNotes,
      moved: false,
    };
  };

  const startOtherDrag = (
    e: React.PointerEvent,
    kind: 'note' | 'terminal' | 'note-resize',
    id: string,
    origX: number,
    origY: number,
  ) => {
    if (
      kind !== 'note-resize' &&
      (e.target as HTMLElement).closest('button, textarea, input, .sticky-resize-handle, .flowmap-port')
    ) {
      return;
    }
    if (e.button === 1 || canvasTool === 'pan' || spaceHeld) return;
    e.stopPropagation();

    if (kind === 'note' && selectedNoteIds.has(id) && selectedScreenIds.size + selectedNoteIds.size > 1) {
      const groupScreens = nodes
        .filter((n) => selectedScreenIds.has(n.screen.id))
        .map((n) => ({ screenId: n.screen.id, origX: n.x, origY: n.y }));
      const groupNotes = (flow.notes ?? [])
        .filter((note) => selectedNoteIds.has(note.id))
        .map((note) => ({ noteId: note.id, origX: note.x, origY: note.y }));

      nodeDragRef.current = {
        kind: 'screens',
        primaryId: id,
        startClientX: e.clientX,
        startClientY: e.clientY,
        origX,
        origY,
        groupScreens,
        groupNotes,
        moved: false,
      };
      return;
    }

    nodeDragRef.current = {
      kind,
      primaryId: id,
      startClientX: e.clientX,
      startClientY: e.clientY,
      origX,
      origY,
      groupScreens: [],
      groupNotes: [],
      moved: false,
    };
  };

  const startWireConnect = (e: React.PointerEvent, node: PositionedNode) => {
    e.stopPropagation();
    e.preventDefault();
    const fromX = node.x + nodeOuterWidth;
    const fromY = node.y + portCenterOffsetY;
    const initial: WireDragState = {
      sourceScreenId: node.screen.id,
      fromX,
      fromY,
      toX: fromX + 36,
      toY: fromY,
      hoverTargetId: null,
    };
    wireDragRef.current = initial;
    setWireDrag(initial);
    viewportRef.current?.setPointerCapture(e.pointerId);
  };

  const handleCreateStickyNote = () => {
    const rect = viewportRef.current?.getBoundingClientRect();
    const centerX = rect ? Math.round((rect.width * 0.42 - pan.x) / mapZoom) : 140;
    const centerY = rect ? Math.round((rect.height * 0.22 - pan.y) / mapZoom) : 40;
    const notesCount = flow.notes?.length ?? 0;
    onAddNote({
      id: `note_${Date.now().toString(36).slice(-4)}`,
      x: centerX + (notesCount % 4) * 24,
      y: centerY + (notesCount % 4) * 24,
      width: 230,
      height: 170,
      text: '',
      color: 'yellow',
    });
  };

  const notes = flow.notes ?? [];
  const totalSelectedCount = selectedScreenIds.size + selectedNoteIds.size;
  const effectiveTool: CanvasTool = spaceHeld ? 'pan' : canvasTool;

  // Compute snapped end-point for active wire drag preview
  const liveWireEnd = useMemo(() => {
    if (!wireDrag) return null;
    if (wireDrag.hoverTargetId === COMPLETE_TARGET) {
      return { x: completeNode.x, y: completeNode.y + Math.round(TERMINAL_H / 2) };
    }
    if (wireDrag.hoverTargetId) {
      const targetNode = nodes.find((n) => n.screen.id === wireDrag.hoverTargetId);
      if (targetNode) {
        return { x: targetNode.x, y: targetNode.y + portCenterOffsetY };
      }
    }
    return { x: wireDrag.toX, y: wireDrag.toY };
  }, [wireDrag, completeNode, nodes, portCenterOffsetY]);

  return (
    <div
      ref={viewportRef}
      className={`flowmap-viewport tool-${effectiveTool} ${isPanning ? 'dragging' : ''} ${
        wireDrag ? 'wiring' : ''
      }`}
      onPointerDown={onCanvasPointerDown}
      onPointerMove={onCanvasPointerMove}
      onPointerUp={onCanvasPointerUp}
      role="region"
      aria-label="Multi-screen branching flow canvas. Drag empty area to marquee-select devices, drag ports to connect screens, hover strings to insert or break."
    >
      {/* Floating HUD */}
      <div className="flowmap-hud">
        <div className="flowmap-hud-left">
          {/* Select vs Pan Tool Toggle */}
          <div className="flowmap-hud-btns" role="group" aria-label="Canvas Interaction Tool">
            <button
              type="button"
              className={`tool-btn ${effectiveTool === 'select' ? 'active' : ''}`}
              aria-pressed={effectiveTool === 'select'}
              title="Select & Marquee Box (V)"
              onClick={() => setCanvasTool('select')}
            >
              <IconCursor size={13} />
              <span>Select</span>
            </button>
            <button
              type="button"
              className={`tool-btn ${effectiveTool === 'pan' ? 'active' : ''}`}
              aria-pressed={effectiveTool === 'pan'}
              title="Pan Canvas (H or hold Space)"
              onClick={() => setCanvasTool('pan')}
            >
              <IconHand size={13} />
              <span>Pan</span>
            </button>
          </div>

          <button
            type="button"
            className="hud-action-btn primary"
            onClick={handleCreateStickyNote}
          >
            <IconPlus size={13} />
            <span>Sticky Note</span>
          </button>

          <button
            type="button"
            className="hud-action-btn"
            onClick={() => {
              setTerminalOverride(null);
              onResetLayout();
            }}
          >
            <IconRotate size={12} />
            <span>Auto-Layout</span>
          </button>

          {totalSelectedCount > 1 && (
            <div className="flowmap-sel-pill" role="status">
              <span className="tabular">{totalSelectedCount} selected · Drag to move group</span>
              <button
                type="button"
                className="ghost-sm-btn"
                onClick={() => {
                  setSelectedScreenIds(new Set());
                  setSelectedNoteIds(new Set());
                }}
              >
                Clear
              </button>
            </div>
          )}

          {graphIssues.length > 0 && (
            <button
              type="button"
              className="flowmap-issue-pill"
              onClick={() => onShowIssues?.()}
              title="Show the issues that block publishing"
            >
              <IconAlert size={13} />
              <span className="tabular">
                {graphIssues.length} {graphIssues.length === 1 ? 'issue' : 'issues'}
              </span>
            </button>
          )}

          {totalSelectedCount <= 1 && graphIssues.length === 0 && (
            <span className="flowmap-hint">
              Drag area to multi-select · Hold Space to pan · Hover strings to insert or break
            </span>
          )}
        </div>

        <div className="flowmap-hud-btns">
          <button
            type="button"
            className="tool-btn tabular"
            aria-label="Zoom out flow map"
            onClick={() => setMapZoom((z) => Math.max(0.35, Number((z - 0.1).toFixed(2))))}
          >
            −
          </button>
          <button
            type="button"
            className="tool-btn tabular"
            onClick={() => {
              setMapZoom(0.92);
              setPan({ x: 40, y: 64 });
            }}
          >
            {Math.round(mapZoom * 100)}% · Reset
          </button>
          <button
            type="button"
            className="tool-btn tabular"
            aria-label="Zoom in flow map"
            onClick={() => setMapZoom((z) => Math.min(1.8, Number((z + 0.1).toFixed(2))))}
          >
            +
          </button>
        </div>
      </div>

      {/* Infinite Pan & Zoom World */}
      <div
        className="flowmap-world"
        style={{
          transform: `translate(${pan.x}px, ${pan.y}px) scale(${mapZoom})`,
          transformOrigin: '0 0',
        }}
      >
        {/* Dynamic Interactive SVG Branch Connectors */}
        <svg className="flowmap-svg" width="1" height="1" aria-hidden="true">
          <defs>
            <marker
              id="arrow-default"
              markerWidth="8"
              markerHeight="8"
              refX="7"
              refY="4"
              orient="auto"
            >
              <path d="M0,1 L7,4 L0,7 Z" fill="var(--flow-edge)" />
            </marker>
            <marker
              id="arrow-branch"
              markerWidth="8"
              markerHeight="8"
              refX="7"
              refY="4"
              orient="auto"
            >
              <path d="M0,1 L7,4 L0,7 Z" fill="var(--accent-bright)" />
            </marker>
            <marker
              id="arrow-hover"
              markerWidth="8"
              markerHeight="8"
              refX="7"
              refY="4"
              orient="auto"
            >
              <path d="M0,1 L7,4 L0,7 Z" fill="var(--accent)" />
            </marker>
          </defs>

          {edges.map((edge) => {
            const dx = Math.max(58, Math.abs(edge.toX - edge.fromX) * 0.42);
            const path = `M ${edge.fromX} ${edge.fromY} C ${edge.fromX + dx} ${edge.fromY}, ${
              edge.toX - dx
            } ${edge.toY}, ${edge.toX - 4} ${edge.toY}`;
            const isHovered = hoveredEdgeId === edge.id;

            return (
              <g key={edge.id}>
                {/* Visible Bezier string */}
                <path
                  d={path}
                  fill="none"
                  stroke={
                    isHovered
                      ? 'var(--accent)'
                      : edge.isConditional
                        ? 'var(--accent-bright)'
                        : 'var(--flow-edge)'
                  }
                  strokeWidth={isHovered ? 3.4 : edge.isConditional ? 2.8 : 2.2}
                  strokeDasharray={edge.isConditional ? '7 4' : undefined}
                  markerEnd={
                    isHovered
                      ? 'url(#arrow-hover)'
                      : edge.isConditional
                        ? 'url(#arrow-branch)'
                        : 'url(#arrow-default)'
                  }
                />
                {/* Generous invisible hover hit-target */}
                <path
                  d={path}
                  fill="none"
                  stroke="transparent"
                  strokeWidth={24}
                  className="flowmap-edge-hit"
                  onMouseEnter={() => keepEdgeHovered(edge.id)}
                  onMouseLeave={() => scheduleEdgeHoverClose(edge.id)}
                />
                {edge.label && (
                  <g transform={`translate(${edge.midX}, ${edge.midY - (isHovered ? 30 : 14)})`}>
                    <rect
                      x={-62}
                      y={-12}
                      width={124}
                      height={24}
                      rx={12}
                      fill="var(--panel)"
                      stroke="var(--accent-bright)"
                      strokeWidth="1.6"
                    />
                    <text
                      x={0}
                      y={4}
                      textAnchor="middle"
                      fontSize="11"
                      fontWeight="700"
                      fill="var(--accent-bright)"
                    >
                      {edge.label.length > 17 ? `${edge.label.slice(0, 16)}…` : edge.label}
                    </text>
                  </g>
                )}
              </g>
            );
          })}

          {/* Live Drag-to-Connect Preview Wire */}
          {wireDrag && liveWireEnd && (
            <path
              d={(() => {
                const dx = Math.max(54, Math.abs(liveWireEnd.x - wireDrag.fromX) * 0.42);
                return `M ${wireDrag.fromX} ${wireDrag.fromY} C ${wireDrag.fromX + dx} ${
                  wireDrag.fromY
                }, ${liveWireEnd.x - dx} ${liveWireEnd.y}, ${liveWireEnd.x} ${liveWireEnd.y}`;
              })()}
              fill="none"
              stroke="var(--accent)"
              strokeWidth={3}
              strokeDasharray="6 4"
              markerEnd="url(#arrow-hover)"
            />
          )}
        </svg>

        {/* Hover Midpoint Controls on Flow Strings (+ Insert Screen & Break String) */}
        {edges.map((edge) => {
          const isHovered = hoveredEdgeId === edge.id;
          const ctx: FlowMapEdgeContext = {
            sourceScreenId: edge.sourceScreenId,
            targetId: edge.targetId,
            ruleIndex: edge.ruleIndex,
            isImplicitLinear: edge.isImplicitLinear,
            isConditional: edge.isConditional,
            midX: edge.midX,
            midY: edge.midY,
          };
          return (
            <div
              key={`ctrl-${edge.id}`}
              className={`flowmap-edge-actions ${isHovered ? 'visible' : ''}`}
              style={{ left: edge.midX, top: edge.midY }}
              onMouseEnter={() => keepEdgeHovered(edge.id)}
              onMouseLeave={() => scheduleEdgeHoverClose(edge.id)}
              onPointerDown={(e) => e.stopPropagation()}
            >
              <button
                type="button"
                className="edge-action-btn add"
                aria-label="Insert new screen on this connection"
                title="Insert new screen here"
                onClick={(e) => {
                  e.stopPropagation();
                  setHoveredEdgeId(null);
                  onInsertScreenOnEdge(ctx);
                }}
              >
                <IconPlus size={13} />
              </button>
              <button
                type="button"
                className="edge-action-btn break"
                aria-label="Break this connection"
                title="Break connection"
                onClick={(e) => {
                  e.stopPropagation();
                  setHoveredEdgeId(null);
                  onBreakEdge(ctx);
                }}
              >
                <IconUnlink size={12} />
              </button>
            </div>
          );
        })}

        {/* Draggable Phone Nodes */}
        {nodes.map((node, idx) => {
          const isPrimarySelected = node.screen.id === selectedScreenId;
          const isInSelection = selectedScreenIds.has(node.screen.id);
          const screenIssues = issueByScreenId.get(node.screen.id) ?? [];
          const isDisconnected = screenIssues.some((i) => i.code === 'disconnected_screen');
          const isUnreachable = screenIssues.some((i) => i.code === 'unreachable_screen');
          const isDeadEnd = screenIssues.some((i) => i.code === 'dead_end_screen');
          const hasError = screenIssues.length > 0;
          const hasOnlySampleReviews = screenIssues.every((i) => i.code === 'sample_reviews');
          const isWireTarget = wireDrag?.hoverTargetId === node.screen.id;

          return (
            <div
              key={node.screen.id}
              className={`flowmap-node ${isPrimarySelected ? 'selected' : ''} ${
                isInSelection && selectedScreenIds.size > 1 ? 'multi-selected' : ''
              } ${hasError ? 'has-issue' : ''} ${isWireTarget ? 'wire-target' : ''}`}
              style={{ left: node.x, top: node.y }}
              onPointerDown={(e) => startScreenNodeDrag(e, node)}
              onDoubleClick={() => onOpenSingleView(node.screen.id)}
            >
              <div className="flowmap-node-label" title="Drag to reposition phone">
                <span className="flowmap-drag-dots" aria-hidden="true">
                  ⋮⋮
                </span>
                <button
                  type="button"
                  className="flowmap-node-icon-btn"
                  aria-label={`Preview ${node.screen.name}`}
                  title={`Preview ${node.screen.name}`}
                  onPointerDown={(e) => e.stopPropagation()}
                  onClick={(e) => {
                    e.stopPropagation();
                    if (onPreviewScreen) onPreviewScreen(node.screen.id);
                    else onOpenSingleView(node.screen.id);
                  }}
                >
                  <IconPlay size={10} />
                </button>
                <span className="flowmap-step-num tabular">{idx + 1}</span>
                <span className="flowmap-node-name">{node.screen.name}</span>
                <span
                  className="flowmap-device-chip tabular"
                  title={`${device.label} · ${device.width} × ${device.height}`}
                >
                  {device.width}
                </span>
                {onAddElementToScreen && (
                  <button
                    type="button"
                    className="flowmap-node-icon-btn"
                    aria-label={`Add element to ${node.screen.name}`}
                    title={`Add element to ${node.screen.name}`}
                    onPointerDown={(e) => e.stopPropagation()}
                    onClick={(e) => {
                      e.stopPropagation();
                      onAddElementToScreen(node.screen.id);
                    }}
                  >
                    <IconPlus size={11} />
                  </button>
                )}
                <button
                  type="button"
                  className="flowmap-node-icon-btn"
                  aria-label={`Duplicate ${node.screen.name}`}
                  title="Duplicate screen"
                  onPointerDown={(e) => e.stopPropagation()}
                  onClick={(e) => {
                    e.stopPropagation();
                    onDuplicateScreen(node.screen, { x: node.x + 36, y: node.y + 44 });
                  }}
                >
                  <IconCopy size={12} />
                </button>
                <button
                  type="button"
                  className="flowmap-open-btn"
                  onPointerDown={(e) => e.stopPropagation()}
                  onClick={(e) => {
                    e.stopPropagation();
                    onOpenSingleView(node.screen.id);
                  }}
                >
                  Edit
                </button>
              </div>

              <div className="flowmap-phone-frame">
                {/* Input Port (Left) */}
                <div
                  className={`flowmap-port port-in ${isWireTarget ? 'active' : ''}`}
                  aria-hidden="true"
                />

                <div style={{ pointerEvents: 'none' }}>
                  <StillContext.Provider value>
                    <PhonePreview
                      flow={flow}
                      device={device}
                      scale={CARD_SCALE}
                      colorMode={colorMode}
                      selectedScreenId={node.screen.id}
                      interactive={false}
                      resetSignal={0}
                    />
                  </StillContext.Provider>
                </div>

                {/* Output port (right): drag to connect to another screen or to Finish */}
                <button
                  type="button"
                  className={`flowmap-port port-out ${isDisconnected ? 'disconnected' : ''}`}
                  aria-label={`Connect ${node.screen.name} to another screen`}
                  title="Drag to connect to another screen or to Finish"
                  onPointerDown={(e) => startWireConnect(e, node)}
                >
                  <span className="port-dot" aria-hidden="true" />
                </button>
              </div>

              {hasError && (
                <button
                  type="button"
                  className="flowmap-node-issue-tag"
                  onClick={(e) => {
                    e.stopPropagation();
                    onShowIssues?.();
                  }}
                >
                  <IconAlert size={11} />
                  <span>
                    {isDisconnected
                      ? 'Disconnected · Drag port →'
                      : isUnreachable
                        ? 'Unreachable · Connect into flow'
                        : isDeadEnd
                          ? 'Dead end · Connect to Finish'
                          : hasOnlySampleReviews
                            ? 'Example reviews · Replace them'
                            : 'Broken link'}
                  </span>
                </button>
              )}
            </div>
          );
        })}

        {/* Draggable Finish terminal: the flow ends here and onComplete runs */}
        <div
          className={`flowmap-terminal ${
            wireDrag?.hoverTargetId === COMPLETE_TARGET ? 'wire-target' : ''
          }`}
          style={{ left: completeNode.x, top: completeNode.y }}
          onPointerDown={(e) =>
            startOtherDrag(e, 'terminal', 'terminal', completeNode.x, completeNode.y)
          }
          title="Drag to move Finish, or drop a wire here to end the flow"
        >
          <div
            className={`flowmap-port port-in ${
              wireDrag?.hoverTargetId === COMPLETE_TARGET ? 'active' : ''
            }`}
            aria-hidden="true"
          />
          <span className="terminal-dot" aria-hidden="true" />
          <strong>Finish</strong>
          <span translate="no">onComplete(answers)</span>
        </div>

        {/* Sticky Notes */}
        {notes.map((note) => {
          const noteW = note.width ?? 230;
          const noteH = note.height ?? 170;
          const isNoteSelected = selectedNoteIds.has(note.id);
          return (
            <div
              key={note.id}
              className={`sticky-note sticky-${note.color} ${isNoteSelected ? 'multi-selected' : ''}`}
              style={{ left: note.x, top: note.y, width: noteW, height: noteH }}
              onPointerDown={(e) => startOtherDrag(e, 'note', note.id, note.x, note.y)}
            >
              <div className="sticky-header">
                <span className="sticky-drag-label" aria-hidden="true">
                  ⋮⋮ Note
                </span>
                <div className="sticky-controls">
                  {NOTE_COLORS.map((c) => (
                    <button
                      key={c.id}
                      type="button"
                      aria-label={`Set sticky note color to ${c.label}`}
                      className={`sticky-swatch ${note.color === c.id ? 'active' : ''}`}
                      style={{ background: c.swatch }}
                      onClick={() => onUpdateNote(note.id, (n) => ({ ...n, color: c.id }))}
                    />
                  ))}
                  <button
                    type="button"
                    className="sticky-del-btn"
                    aria-label="Delete sticky note"
                    onClick={() => onDeleteNote(note.id)}
                  >
                    <IconTrash size={12} />
                  </button>
                </div>
              </div>
              <textarea
                aria-label="Sticky note text"
                className="sticky-textarea"
                placeholder="Write a flow note, A/B hypothesis, or dev handoff comment…"
                value={note.text}
                onChange={(e) => onUpdateNote(note.id, (n) => ({ ...n, text: e.target.value }))}
              />
              <div
                className="sticky-resize-handle"
                role="slider"
                aria-label="Resize sticky note"
                aria-valuenow={noteW}
                tabIndex={0}
                title="Drag corner to resize note"
                onPointerDown={(e) => startOtherDrag(e, 'note-resize', note.id, noteW, noteH)}
              />
            </div>
          );
        })}
      </div>

      {/* Viewport-Space Crisp Marquee Selection Box */}
      {marquee && (
        <div
          className="flowmap-marquee-box"
          aria-hidden="true"
          style={{
            left: Math.min(marquee.startX, marquee.currX),
            top: Math.min(marquee.startY, marquee.currY),
            width: Math.abs(marquee.currX - marquee.startX),
            height: Math.abs(marquee.currY - marquee.startY),
          }}
        />
      )}
    </div>
  );
});
