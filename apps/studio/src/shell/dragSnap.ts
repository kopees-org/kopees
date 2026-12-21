import { ELEMENT_OFFSET_X_LIMIT, ELEMENT_OFFSET_Y_LIMIT } from '@kopees/core';
import type { SelectionTarget } from '../PhonePreview';

/** Snap thresholds from DESIGN.md -> "Moving elements on the phone". */
export const SNAP_VERTICAL_CENTER_PX = 6;
export const SNAP_SIBLING_CENTER_PX = 5;
export const DRAG_ACTIVATION_PX = 3;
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
  baseRect: RectBox;
  safeArea: SafeAreaBounds;
  screenCenterX: number;
  siblingCenterYs: number[];
  maxOffsetX?: number;
  maxOffsetY?: number;
}

export interface DragComputeResult {
  offsetX: number;
  offsetY: number;
  snapVerticalCenterX: number | null;
  snapHorizontalCenterY: number | null;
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

/**
 * Pure 60fps drag geometry: clamps to the phone's safe area and schema limits,
 * then snaps element centre to the screen's vertical centre (within 6px) and
 * to sibling elements' horizontal centre lines (within 5px).
 */
export function computeDragPosition(input: DragComputeInput): DragComputeResult {
  const maxX = input.maxOffsetX ?? ELEMENT_OFFSET_X_LIMIT;
  const maxY = input.maxOffsetY ?? ELEMENT_OFFSET_Y_LIMIT;

  const [minX, hiX] = computeAxisBounds(
    input.baseRect.left,
    input.baseRect.width,
    input.safeArea.left,
    input.safeArea.right,
    maxX,
  );
  const [minY, hiY] = computeAxisBounds(
    input.baseRect.top,
    input.baseRect.height,
    input.safeArea.top,
    input.safeArea.bottom,
    maxY,
  );

  let offsetX = clamp(Math.round(input.origOffsetX + input.rawDeltaX), minX, hiX);
  let offsetY = clamp(Math.round(input.origOffsetY + input.rawDeltaY), minY, hiY);

  let snapVerticalCenterX: number | null = null;
  const candidateCenterX = input.baseRect.left + offsetX + input.baseRect.width / 2;
  if (Math.abs(candidateCenterX - input.screenCenterX) <= SNAP_VERTICAL_CENTER_PX) {
    const snappedX = clamp(
      Math.round(input.screenCenterX - input.baseRect.width / 2 - input.baseRect.left),
      minX,
      hiX,
    );
    const resultingCenterX = input.baseRect.left + snappedX + input.baseRect.width / 2;
    if (Math.abs(resultingCenterX - input.screenCenterX) <= 1.5) {
      offsetX = snappedX;
      snapVerticalCenterX = input.screenCenterX;
    }
  }

  let snapHorizontalCenterY: number | null = null;
  const candidateCenterY = input.baseRect.top + offsetY + input.baseRect.height / 2;
  let bestSibY: number | null = null;
  let bestDist = SNAP_SIBLING_CENTER_PX + 1;
  for (const sibY of input.siblingCenterYs) {
    const d = Math.abs(candidateCenterY - sibY);
    if (d <= SNAP_SIBLING_CENTER_PX && d < bestDist) {
      bestDist = d;
      bestSibY = sibY;
    }
  }
  if (bestSibY !== null) {
    const snappedY = clamp(
      Math.round(bestSibY - input.baseRect.height / 2 - input.baseRect.top),
      minY,
      hiY,
    );
    const resultingCenterY = input.baseRect.top + snappedY + input.baseRect.height / 2;
    if (Math.abs(resultingCenterY - bestSibY) <= 1.5) {
      offsetY = snappedY;
      snapHorizontalCenterY = bestSibY;
    }
  }

  return {
    offsetX,
    offsetY,
    snapVerticalCenterX,
    snapHorizontalCenterY,
    visualCenterX: input.baseRect.left + offsetX + input.baseRect.width / 2,
    visualBottomY: input.baseRect.top + offsetY + input.baseRect.height,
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
  lifted?: boolean;
}): string | undefined {
  const parts: string[] = [];
  if (opts.centerXPin) parts.push('translateX(-50%)');
  if (opts.centerYPin) parts.push('translateY(-50%)');
  if (opts.offsetX !== 0 || opts.offsetY !== 0 || opts.lifted) {
    parts.push(`translate3d(${opts.offsetX}px, ${opts.offsetY}px, 0)`);
  }
  if (opts.lifted) {
    parts.push('scale(1.03)');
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
