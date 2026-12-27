import { ELEMENT_OFFSET_X_LIMIT, ELEMENT_OFFSET_Y_LIMIT } from '@kopees/core';
import type { SelectionTarget } from '../PhonePreview';

/** Snap distances from DESIGN.md -> "Moving elements on the phone", in pixels on the user's screen. */
export const SNAP_PX = 4;
/** In phone pixels, like the grid itself: it only pulls when a line is really near. */
export const SNAP_GRID_PX = 2;
export const GRID_PX = 8;
export const DRAG_ACTIVATION_PX = 3;
/** How much of a shape stays on the page when it's moved over the edge. */
const BLEED_KEEP = 16;
export const NUDGE_RUN_IDLE_MS = 650;

export interface RectBox {
  left: number;
  top: number;
  width: number;
  height: number;
}

export interface SafeAreaBounds {
  left: number;
  top: number;
  right: number;
  bottom: number;
}

export interface DragComputeInput {
  origOffsetX: number;
  origOffsetY: number;
  rawDeltaX: number;
  rawDeltaY: number;
  /** Where the element would be without its offsets. */
  baseRect: RectBox;
  safeArea: SafeAreaBounds;
  screen: { width: number; height: number };
  /** Space the screen keeps free on its left and right. */
  marginX: number;
  /** Shapes may stick out of the safe area, as long as a piece stays in it. */
  bleed?: boolean;
  /** Every other element on the screen. */
  siblings: RectBox[];
  /** How far the phone is zoomed, so snapping feels the same at every zoom. */
  scale?: number;
  /** Also snap to the grid, where nothing better is near. */
  grid?: boolean;
  /** Off while ⌘ or Ctrl is held. */
  snap?: boolean;
  /** Shift: move along one axis only. */
  straight?: boolean;
}

/** Two equal distances between neighbours, or more in a row. */
export interface GapMark {
  axis: 'x' | 'y';
  /** Where the gap starts and ends along its axis. */
  from: number;
  to: number;
  /** Where to draw it on the other axis. */
  at: number;
}

export interface DragComputeResult {
  offsetX: number;
  offsetY: number;
  /** Every line the element is on now: x for vertical ones, y for horizontal ones. */
  guidesX: number[];
  guidesY: number[];
  gaps: GapMark[];
  /** The element's own edges and middles, where it isn't on a line. Shown fainter. */
  ownX: number[];
  ownY: number[];
  /** The element itself, as drawn. */
  box: RectBox;
  visualCenterX: number;
  visualBottomY: number;
}

function clamp(value: number, min: number, max: number): number {
  if (min > max) return Math.round((min + max) / 2);
  return Math.max(min, Math.min(max, value));
}

function computeAxisBounds(
  baseStart: number,
  size: number,
  safeStart: number,
  safeEnd: number,
  schemaLimit: number,
): [number, number] {
  const minBySafe = Math.ceil(safeStart - baseStart);
  const maxBySafe = Math.floor(safeEnd - (baseStart + size));
  const safeLo = Math.min(minBySafe, maxBySafe);
  const safeHi = Math.max(minBySafe, maxBySafe);
  const lo = Math.max(-schemaLimit, Math.min(schemaLimit, safeLo));
  const hi = Math.max(-schemaLimit, Math.min(schemaLimit, safeHi));
  return lo <= hi ? [lo, hi] : [-schemaLimit, schemaLimit];
}

/** An element along one axis. `cross` is its range on the other one. */
interface Span {
  start: number;
  end: number;
  cross: [number, number];
}

/** Offsets are whole pixels and centres often aren't, so a match can be half a pixel off. */
const ON_LINE = 0.75;
const mid = (s: { start: number; end: number }) => (s.start + s.end) / 2;
const overlaps = (a: Span, b: Span) => a.cross[0] < b.cross[1] && b.cross[0] < a.cross[1];

/** The nearest elements before and after `me`, among the ones it lines up with. */
function neighbours(me: Span, siblings: Span[]): { before: Span[]; after: Span[] } {
  const inLine = siblings.filter((s) => overlaps(s, me));
  return {
    before: inLine.filter((s) => mid(s) < mid(me)).sort((a, b) => b.end - a.end),
    after: inLine.filter((s) => mid(s) >= mid(me)).sort((a, b) => a.start - b.start),
  };
}

/** Starts that would make the gaps around `me` equal. */
function evenStarts(me: Span, siblings: Span[]): number[] {
  const size = me.end - me.start;
  const { before, after } = neighbours(me, siblings);
  const [b1, b2] = before;
  const [a1, a2] = after;
  const starts: number[] = [];
  if (b1 && a1 && a1.start - b1.end > size) starts.push((b1.end + a1.start - size) / 2);
  if (b1 && b2 && b1.start > b2.end) starts.push(b1.end + (b1.start - b2.end));
  if (a1 && a2 && a2.start > a1.end) starts.push(a1.start - (a2.start - a1.end) - size);
  return starts;
}

/** The gaps next to `me` that are equal to another one. */
function evenGaps(me: Span, siblings: Span[], axis: 'x' | 'y'): GapMark[] {
  const { before, after } = neighbours(me, siblings);
  const row = [before[1], before[0], me, after[0], after[1]];
  const gaps = row.slice(1).flatMap((next, i) => {
    const prev = row[i];
    if (!prev || !next || next.start - prev.end < 1) return [];
    const from = Math.max(prev.cross[0], next.cross[0]);
    const to = Math.min(prev.cross[1], next.cross[1]);
    return [{ beside: prev === me || next === me, mark: { axis, from: prev.end, to: next.start, at: (from + to) / 2 } }];
  });
  const size = (g: (typeof gaps)[number]) => g.mark.to - g.mark.from;
  const beside = gaps.filter((g) => g.beside && gaps.some((o) => o !== g && Math.abs(size(o) - size(g)) <= 2 * ON_LINE));
  return gaps.filter((g) => beside.some((b) => Math.abs(size(b) - size(g)) <= 2 * ON_LINE)).map((g) => g.mark);
}

interface AxisInput {
  /** Where the element starts without its offset, and its size. */
  base: number;
  size: number;
  offset: number;
  bounds: [number, number];
  cross: [number, number];
  siblings: Span[];
  /** Lines of the screen itself, for edges and for the middle. */
  edges: number[];
  middle: number;
  /** Where one of the grid's lines is, or null without a grid. */
  gridOrigin: number | null;
  reach: number;
}

const spanAt = (a: AxisInput, offset: number): Span => ({ start: a.base + offset, end: a.base + offset + a.size, cross: a.cross });

/** The offset that puts the element on the nearest line. Edges go to edges and middles to middles. */
function snapAxis(a: AxisInput): number {
  const me = spanAt(a, a.offset);
  const edges = [...a.edges, ...a.siblings.flatMap((s) => [s.start, s.end])];
  const moves = [
    a.middle - mid(me),
    ...a.siblings.map((s) => mid(s) - mid(me)),
    ...edges.flatMap((at) => [at - me.start, at - me.end]),
    ...evenStarts(me, a.siblings).map((start) => start - me.start),
  ];
  const nearest = (list: number[], reach: number) => {
    let best: number | null = null;
    for (const move of list) {
      const offset = Math.round(a.offset + move);
      if (Math.abs(move) > reach || offset < a.bounds[0] || offset > a.bounds[1]) continue;
      if (best === null || Math.abs(move) < Math.abs(best)) best = move;
    }
    return best;
  };
  let move = nearest(moves, a.reach);
  if (move === null && a.gridOrigin !== null) {
    const { gridOrigin } = a;
    const toGrid = (at: number) => gridOrigin + Math.round((at - gridOrigin) / GRID_PX) * GRID_PX - at;
    move = nearest([toGrid(me.start), toGrid(me.end)], SNAP_GRID_PX);
  }
  return move === null ? a.offset : Math.round(a.offset + move);
}

/** Every line the element is on, however it got there. */
function linesOn(a: AxisInput, me: Span): number[] {
  const near = (x: number, y: number) => Math.abs(x - y) <= ON_LINE;
  const middles = [a.middle, ...a.siblings.map(mid)].filter((at) => near(at, mid(me)));
  const edges = [...a.edges, ...a.siblings.flatMap((s) => [s.start, s.end])].filter((at) => near(at, me.start) || near(at, me.end));
  const lines: number[] = [];
  for (const at of [...edges, ...middles]) if (!lines.some((l) => Math.abs(l - at) <= 2 * ON_LINE)) lines.push(at);
  return lines.sort((x, y) => x - y);
}

/** The element's edges and middle that no guide covers. */
function ownLines(me: Span, guides: number[]): number[] {
  return [me.start, mid(me), me.end].filter((at) => !guides.some((g) => Math.abs(g - at) <= 2 * ON_LINE));
}

/**
 * Where a dragged element goes, and which guides to show. It's kept inside the safe area and
 * the schema's limits, then snaps to the nearest line within reach.
 */
export function computeDragPosition(input: DragComputeInput): DragComputeResult {
  const { baseRect: base, safeArea, screen, marginX, scale = 1, grid = false, snap = true } = input;
  const outX = input.bleed ? Math.max(0, base.width - BLEED_KEEP) : 0;
  const outY = input.bleed ? Math.max(0, base.height - BLEED_KEEP) : 0;
  const boundsX = computeAxisBounds(base.left, base.width, safeArea.left - outX, safeArea.right + outX, ELEMENT_OFFSET_X_LIMIT);
  const boundsY = computeAxisBounds(base.top, base.height, safeArea.top - outY, safeArea.bottom + outY, ELEMENT_OFFSET_Y_LIMIT);

  const sideways = Math.abs(input.rawDeltaX) >= Math.abs(input.rawDeltaY);
  const movesX = !input.straight || sideways;
  const movesY = !input.straight || !sideways;
  let offsetX = movesX ? clamp(Math.round(input.origOffsetX + input.rawDeltaX), ...boundsX) : input.origOffsetX;
  let offsetY = movesY ? clamp(Math.round(input.origOffsetY + input.rawDeltaY), ...boundsY) : input.origOffsetY;

  const reach = SNAP_PX / scale;
  const axisX = (): AxisInput => ({
    base: base.left,
    size: base.width,
    offset: offsetX,
    bounds: boundsX,
    cross: [base.top + offsetY, base.top + offsetY + base.height],
    siblings: input.siblings.map((s) => ({ start: s.left, end: s.left + s.width, cross: [s.top, s.top + s.height] })),
    edges: [marginX, screen.width - marginX],
    middle: screen.width / 2,
    gridOrigin: grid ? screen.width / 2 : null,
    reach,
  });
  const axisY = (): AxisInput => ({
    base: base.top,
    size: base.height,
    offset: offsetY,
    bounds: boundsY,
    cross: [base.left + offsetX, base.left + offsetX + base.width],
    siblings: input.siblings.map((s) => ({ start: s.top, end: s.top + s.height, cross: [s.left, s.left + s.width] })),
    edges: [safeArea.top, safeArea.bottom],
    middle: screen.height / 2,
    gridOrigin: grid ? 0 : null,
    reach,
  });
  if (snap && movesX) offsetX = snapAxis(axisX());
  if (snap && movesY) offsetY = snapAxis(axisY());

  const x = axisX();
  const y = axisY();
  const meX = spanAt(x, offsetX);
  const meY = spanAt(y, offsetY);
  const guidesX = snap ? linesOn(x, meX) : [];
  const guidesY = snap ? linesOn(y, meY) : [];
  return {
    offsetX,
    offsetY,
    guidesX,
    guidesY,
    ownX: ownLines(meX, guidesX),
    ownY: ownLines(meY, guidesY),
    gaps: snap ? [...evenGaps(meX, x.siblings, 'x'), ...evenGaps(meY, y.siblings, 'y')] : [],
    box: { left: meX.start, top: meY.start, width: meX.end - meX.start, height: meY.end - meY.start },
    visualCenterX: mid(meX),
    visualBottomY: meY.end,
  };
}

/**
 * Builds a GPU-composited CSS transform string using translate3d() so dragging
 * never triggers layout reflow.
 */
export function buildElementTransform(opts: {
  centerXPin?: boolean;
  centerYPin?: boolean;
  offsetX: number;
  offsetY: number;
}): string | undefined {
  const parts: string[] = [];
  if (opts.centerXPin) parts.push('translateX(-50%)');
  if (opts.centerYPin) parts.push('translateY(-50%)');
  if (opts.offsetX !== 0 || opts.offsetY !== 0) {
    parts.push(`translate3d(${opts.offsetX}px, ${opts.offsetY}px, 0)`);
  }
  return parts.length > 0 ? parts.join(' ') : undefined;
}

export interface LiveDragPosition {
  screenId: string;
  target: SelectionTarget;
  offsetX: number;
  offsetY: number;
}

export interface DragPositionBus {
  emit: (pos: LiveDragPosition | null) => void;
  getSnapshot: () => LiveDragPosition | null;
  subscribe: (listener: (pos: LiveDragPosition | null) => void) => () => void;
}

/**
 * Pub/sub bus carrying live (x, y) coordinates during a 60fps pointer drag so
 * only the Style panel's X/Y fields update without re-rendering the editor.
 */
export function createDragPositionBus(): DragPositionBus {
  let current: LiveDragPosition | null = null;
  const listeners = new Set<(pos: LiveDragPosition | null) => void>();
  return {
    emit(pos) {
      current = pos;
      for (const listener of listeners) {
        listener(pos);
      }
    },
    getSnapshot() {
      return current;
    },
    subscribe(listener) {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },
  };
}

export function selectionMatchesTarget(
  selection: SelectionTarget,
  target: SelectionTarget,
): boolean {
  if (selection.kind !== target.kind) return false;
  if (selection.kind === 'block' && target.kind === 'block') {
    return selection.blockId === target.blockId;
  }
  return true;
}
