import { ELEMENT_OFFSET_X_LIMIT, ELEMENT_OFFSET_Y_LIMIT, ShapeSchema, type Block, type ElementLayout, type Shape, type ShapeKind } from '@kopees/core';
import { PLAIN_LAYOUT } from './layerOrder';

export const SHAPE_TOOLS: Array<{ kind: ShapeKind; label: string; shortcut?: string }> = [
  { kind: 'rectangle', label: 'Rectangle', shortcut: 'r' },
  { kind: 'ellipse', label: 'Circle', shortcut: 'o' },
  { kind: 'line', label: 'Line', shortcut: 'l' },
  { kind: 'arrow', label: 'Arrow', shortcut: 'shift+l' },
  { kind: 'triangle', label: 'Triangle' },
  { kind: 'diamond', label: 'Diamond' },
  { kind: 'hexagon', label: 'Hexagon' },
  { kind: 'star', label: 'Star' },
];

export const shapeLabel = (kind: string): string => SHAPE_TOOLS.find((t) => t.kind === kind)?.label ?? 'Shape';

export const isLine = (kind: string): boolean => kind === 'line' || kind === 'arrow';
/** Drawn as large as fits a square, so a stretched box would only be empty space. */
export const isSquare = (kind: string): boolean => kind === 'diamond' || kind === 'hexagon' || kind === 'star';

const MIN = 8;
const MAX_W = 800;
const MAX_H = 900;
const clamp = (v: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, v));
const round = Math.round;

const LINE_BOX = { line: 12, arrow: 24 } as const;

export function newShape(kind: ShapeKind, size: Partial<Pick<Shape, 'width' | 'height' | 'rotate'>> = {}): Shape {
  const box = isLine(kind) ? { width: 160, height: LINE_BOX[kind as 'line'], strokeWidth: 3 } : { width: 120, height: 120 };
  return ShapeSchema.parse({ kind, ...box, ...size });
}

let count = 0;

/** A shape as a block. See `ShapeSchema`: it's a spacer, so older SDKs still show the flow. */
export function shapeBlock(shape: Shape, at?: { offsetX: number; offsetY: number }): Extract<Block, { type: 'spacer' }> {
  return {
    id: `shape_${Date.now().toString(36).slice(-5)}${(count++ % 36).toString(36)}`,
    type: 'spacer',
    slot: 'body',
    heightPx: 4,
    showDivider: false,
    shape,
    layout: {
      ...PLAIN_LAYOUT,
      verticalAlign: 'top',
      offsetX: clamp(round(at?.offsetX ?? 0), -ELEMENT_OFFSET_X_LIMIT, ELEMENT_OFFSET_X_LIMIT),
      offsetY: clamp(round(at?.offsetY ?? 40), -ELEMENT_OFFSET_Y_LIMIT, ELEMENT_OFFSET_Y_LIMIT),
    },
  };
}

interface Point {
  x: number;
  y: number;
}
interface Held {
  /** Shift: a square, a circle, or a line at a multiple of 45°. */
  even?: boolean;
  /** Alt: around the middle. */
  middle?: boolean;
}
/** A shape and where its middle is. */
export interface PlacedShape {
  shape: Shape;
  center: Point;
}

/** The shape drawn by dragging from one point to another. A click gives one of the usual size. */
export function drawShape(kind: ShapeKind, from: Point, to: Point, held: Held = {}): PlacedShape {
  let dx = to.x - from.x;
  let dy = to.y - from.y;
  if (Math.hypot(dx, dy) < 4) return { shape: newShape(kind), center: from };

  if (isLine(kind)) {
    const angle = held.even ? round(Math.atan2(dy, dx) / (Math.PI / 4)) * (Math.PI / 4) : Math.atan2(dy, dx);
    const length = Math.hypot(dx, dy);
    dx = Math.cos(angle) * length;
    dy = Math.sin(angle) * length;
    const center = held.middle ? from : { x: from.x + dx / 2, y: from.y + dy / 2 };
    return { shape: newShape(kind, { width: clamp(round(length * (held.middle ? 2 : 1)), MIN, MAX_W), rotate: turn((angle * 180) / Math.PI) }), center };
  }

  let w = Math.abs(dx);
  let h = Math.abs(dy);
  if (held.even || isSquare(kind)) w = h = Math.max(w, h);
  if (held.middle) return { shape: newShape(kind, { width: clamp(round(w * 2), MIN, MAX_W), height: clamp(round(h * 2), MIN, MAX_H) }), center: from };
  w = clamp(round(w), MIN, MAX_W);
  h = clamp(round(h), MIN, MAX_H);
  return { shape: newShape(kind, { width: w, height: h }), center: { x: from.x + (Math.sign(dx || 1) * w) / 2, y: from.y + (Math.sign(dy || 1) * h) / 2 } };
}

/** Whole degrees from -180 to 180. */
export const turn = (deg: number): number => {
  const d = round(((((deg + 180) % 360) + 360) % 360) - 180);
  return d === 0 ? 0 : d;
};

/** Which sides a handle moves: -1 left or top, 1 right or bottom, 0 neither. */
export interface Handle {
  x: -1 | 0 | 1;
  y: -1 | 0 | 1;
}

/** A shape after one of its handles moved by `dx`, `dy` on the screen. The other side stays where it is. */
export function resizeShape({ shape, center }: PlacedShape, handle: Handle, dx: number, dy: number, held: Held = {}): PlacedShape {
  if (isLine(shape.kind)) {
    // An end of the line follows the pointer, the other end stays.
    const a = (shape.rotate * Math.PI) / 180;
    const half = { x: (Math.cos(a) * shape.width) / 2, y: (Math.sin(a) * shape.width) / 2 };
    const side = handle.x || 1;
    const fixed = held.middle ? center : { x: center.x - side * half.x, y: center.y - side * half.y };
    const end = { x: center.x + side * half.x + dx, y: center.y + side * half.y + dy };
    const from = side === 1 ? fixed : end;
    const to = side === 1 ? end : fixed;
    let angle = Math.atan2(to.y - from.y, to.x - from.x);
    if (held.even) angle = round(angle / (Math.PI / 4)) * (Math.PI / 4);
    const width = clamp(round(Math.hypot(to.x - from.x, to.y - from.y) * (held.middle ? 2 : 1)), MIN, MAX_W);
    const middle = held.middle ? center : { x: fixed.x + (side * Math.cos(angle) * width) / 2, y: fixed.y + (side * Math.sin(angle) * width) / 2 };
    return { shape: { ...shape, width, rotate: turn((angle * 180) / Math.PI) }, center: middle };
  }

  const a = (shape.rotate * Math.PI) / 180;
  const cos = Math.cos(a);
  const sin = Math.sin(a);
  const twice = held.middle ? 2 : 1;
  let w = shape.width + handle.x * (dx * cos + dy * sin) * twice;
  let h = shape.height + handle.y * (dy * cos - dx * sin) * twice;
  if (held.even || isSquare(shape.kind)) {
    const by = handle.x === 0 ? h / shape.height : handle.y === 0 ? w / shape.width : Math.max(w / shape.width, h / shape.height);
    const least = MIN / Math.min(shape.width, shape.height);
    const most = Math.min(MAX_W / shape.width, MAX_H / shape.height);
    const times = clamp(by, Math.min(1, least), most);
    w = shape.width * times;
    h = shape.height * times;
  }
  w = clamp(round(w), Math.min(MIN, shape.width), MAX_W);
  h = clamp(round(h), Math.min(MIN, shape.height), MAX_H);
  if (held.middle) return { shape: { ...shape, width: w, height: h }, center };
  const moveX = (handle.x * (w - shape.width)) / 2;
  const moveY = (handle.y * (h - shape.height)) / 2;
  return { shape: { ...shape, width: w, height: h }, center: { x: center.x + moveX * cos - moveY * sin, y: center.y + moveX * sin + moveY * cos } };
}

/** The layout that puts the shape's middle there, after its size changed. In the page's flow it stays in its place. */
export function layoutAfterResize(layout: ElementLayout, before: PlacedShape, after: PlacedShape): ElementLayout {
  const dw = after.shape.width - before.shape.width;
  const dh = after.shape.height - before.shape.height;
  const moveX = after.center.x - before.center.x;
  const moveY = after.center.y - before.center.y;
  // From the side the element hangs on.
  const x = moveX - (layout.horizontalAlign === 'left' ? dw / 2 : layout.horizontalAlign === 'right' ? -dw / 2 : 0);
  const y = layout.verticalAlign === 'flow' ? 0 : moveY - (layout.verticalAlign === 'top' ? dh / 2 : layout.verticalAlign === 'bottom' ? -dh / 2 : 0);
  return {
    ...layout,
    offsetX: clamp(round(layout.offsetX + x), -ELEMENT_OFFSET_X_LIMIT, ELEMENT_OFFSET_X_LIMIT),
    offsetY: clamp(round(layout.offsetY + y), -ELEMENT_OFFSET_Y_LIMIT, ELEMENT_OFFSET_Y_LIMIT),
  };
}

/** Offsets that put a shape's middle at a point of the page, for a shape pinned to its top. */
export function offsetsOn(page: HTMLElement, center: Point, shape: Shape): { offsetX: number; offsetY: number } {
  const top = parseFloat(getComputedStyle(page).paddingTop) || 0;
  return { offsetX: center.x - page.offsetWidth / 2, offsetY: center.y - shape.height / 2 - top };
}
