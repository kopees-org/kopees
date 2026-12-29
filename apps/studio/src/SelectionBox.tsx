import React, { useLayoutEffect, useRef, useState } from 'react';
import type { Block, ElementLayout, Shape, ShapeKind, Theme } from '@kopees/core';
import { ShapeArt } from './ShapeArt';
import { PLAIN_LAYOUT } from './shell/layerOrder';
import { drawShape, isLine, isSquare, layoutAfterResize, offsetsOn, resizeShape, shapeLabel, turn, type Handle, type PlacedShape } from './shell/shapeTools';

/** What dragging a handle changes on an element. */
export interface ElementChange {
  layout: Partial<ElementLayout>;
  shape?: Partial<Shape>;
}

/** Only what a handle changes: the rest may differ between light and dark mode. */
const placeOf = ({ offsetX, offsetY }: ElementLayout) => ({ offsetX, offsetY });
const sizeOf = ({ width, height, rotate }: Shape) => ({ width, height, rotate });

export function withChange(block: Block, { layout, shape }: ElementChange): Block {
  const next = { ...block, layout: { ...(block.layout ?? PLAIN_LAYOUT), ...layout } } as Block;
  return shape && next.type === 'spacer' && next.shape ? { ...next, shape: { ...next.shape, ...shape } } : next;
}

/** Elements whose width people set. Others are as wide as what's in them. */
const WIDE = new Set<Block['type']>(['heading', 'subtext', 'button', 'text_input', 'quiz_single', 'quiz_multi', 'feature_list', 'social_proof', 'comparison', 'loader', 'permission', 'media', 'media_showcase', 'hero']);
const WIDTH_MIN = 60;
const WIDTH_MAX = 380;

const CORNERS: Handle[] = [{ x: -1, y: -1 }, { x: 1, y: -1 }, { x: 1, y: 1 }, { x: -1, y: 1 }];
const SIDES: Handle[] = [{ x: 0, y: -1 }, { x: 1, y: 0 }, { x: 0, y: 1 }, { x: -1, y: 0 }];
const ENDS: Handle[] = [{ x: -1, y: 0 }, { x: 1, y: 0 }];

interface Box {
  left: number;
  top: number;
  width: number;
  height: number;
}

/** The resize cursor for a handle on a shape turned by `rotate`. */
function cursorOf({ x, y }: Handle, rotate: number): string {
  const angle = (Math.atan2(y, x) * 180) / Math.PI + rotate;
  return ['ew-resize', 'nwse-resize', 'ns-resize', 'nesw-resize'][((Math.round(angle / 45) % 4) + 4) % 4]!;
}

/**
 * The outline, name and handles of the selected element. It lies over the phone and not in the
 * element, so nothing in front of the element covers it.
 */
export function SelectionBox({
  block,
  screenRef,
  scale,
  label,
  onStartDrag,
  onMoveDrag,
  onEndDrag,
  onCancelDrag,
  onPick,
  onChange,
  onCommit,
}: {
  block: Block;
  screenRef: React.RefObject<HTMLDivElement | null>;
  scale: number;
  label: string;
  onStartDrag: (e: React.PointerEvent) => void;
  onMoveDrag: (e: React.PointerEvent) => void;
  onEndDrag: (e: React.PointerEvent) => void;
  onCancelDrag: (e: React.PointerEvent) => void;
  /** A click that wasn't a drag: select what's in front there. */
  onPick: (e: React.MouseEvent) => void;
  /** While a handle moves. `null` puts everything back. */
  onChange: (change: ElementChange | null) => void;
  onCommit: (change: ElementChange) => void;
}) {
  const ref = useRef<HTMLDivElement>(null);
  const [box, setBox] = useState<Box | null>(null);
  const held = useRef<{ id: number; x: number; y: number; layout: ElementLayout; size: PlacedShape; middle: { x: number; y: number }; handle: Handle | null; last: ElementChange | null } | null>(null);

  const measure = () => {
    const stage = ref.current?.parentElement?.getBoundingClientRect();
    const zone = screenRef.current?.querySelector(`[data-drag-id="${CSS.escape(block.id)}"]`)?.getBoundingClientRect();
    if (!stage || !zone) return setBox(null);
    const next = { left: zone.left - stage.left, top: zone.top - stage.top, width: zone.width, height: zone.height };
    setBox((was) => (was && (Object.keys(next) as Array<keyof Box>).every((k) => Math.abs(was[k] - next[k]) < 0.05) ? was : next));
  };
  // Whatever changed on the phone may have moved the element.
  useLayoutEffect(measure);
  const latest = useRef(measure);
  latest.current = measure;
  useLayoutEffect(() => {
    const screen = screenRef.current;
    const zone = screen?.querySelector(`[data-drag-id="${CSS.escape(block.id)}"]`);
    if (!screen || !zone) return;
    const again = () => latest.current();
    const sizes = new ResizeObserver(again);
    sizes.observe(zone);
    sizes.observe(screen);
    const events = ['scroll', 'animationend', 'transitionend'] as const;
    for (const name of events) screen.addEventListener(name, again, true);
    // Text moves once its font is there.
    document.fonts.addEventListener('loadingdone', again);
    return () => {
      sizes.disconnect();
      document.fonts.removeEventListener('loadingdone', again);
      for (const name of events) screen.removeEventListener(name, again, true);
    };
  }, [block.id, screenRef]);

  const shape = block.type === 'spacer' ? block.shape : undefined;
  const rotate = shape?.rotate ?? 0;
  const handles = shape ? (isLine(shape.kind) ? ENDS : isSquare(shape.kind) ? CORNERS : [...SIDES, ...CORNERS]) : WIDE.has(block.type) && block.slot !== 'header' ? ENDS : [];
  const pad = shape ? 0 : 2;

  const start = (e: React.PointerEvent, handle: Handle | null) => {
    if (e.button !== 0 || !box || !ref.current) return;
    e.stopPropagation();
    e.preventDefault();
    const r = ref.current.getBoundingClientRect();
    held.current = {
      id: e.pointerId,
      x: e.clientX,
      y: e.clientY,
      layout: block.layout ?? PLAIN_LAYOUT,
      size: { shape: shape ?? ({ kind: '', width: box.width / scale, height: box.height / scale, rotate: 0 } as Shape), center: { x: 0, y: 0 } },
      middle: { x: (r.left + r.right) / 2, y: (r.top + r.bottom) / 2 },
      handle,
      last: null,
    };
    e.currentTarget.setPointerCapture(e.pointerId);
  };

  const move = (e: React.PointerEvent) => {
    const from = held.current;
    if (!from || from.id !== e.pointerId) return;
    const { layout } = from;
    let change: ElementChange;
    if (!from.handle) {
      const angle = (x: number, y: number) => (Math.atan2(y - from.middle.y, x - from.middle.x) * 180) / Math.PI;
      const by = from.size.shape.rotate + angle(e.clientX, e.clientY) - angle(from.x, from.y);
      const near = Math.round(by / 90) * 90;
      change = { layout: {}, shape: { rotate: turn(e.shiftKey ? Math.round(by / 15) * 15 : Math.abs(by - near) < 3 ? near : by) } };
    } else {
      const keys = { even: e.shiftKey, middle: e.altKey };
      const dx = (e.clientX - from.x) / scale;
      const dy = (e.clientY - from.y) / scale;
      if (shape) {
        const after = resizeShape(from.size, from.handle, dx, dy, keys);
        change = { layout: placeOf(layoutAfterResize(layout, from.size, after)), shape: sizeOf(after.shape) };
      } else {
        const width = Math.max(WIDTH_MIN, Math.min(WIDTH_MAX, Math.round(from.size.shape.width + from.handle.x * dx * (keys.middle ? 2 : 1))));
        const by = keys.middle ? 0 : (from.handle.x * (width - from.size.shape.width)) / 2;
        const after = { shape: { ...from.size.shape, width }, center: { x: by, y: 0 } };
        change = { layout: { ...placeOf(layoutAfterResize(layout, from.size, after)), widthMode: 'fixed', widthPx: width } };
      }
    }
    from.last = change;
    onChange(change);
  };

  const end = (e: React.PointerEvent, cancelled = false) => {
    const from = held.current;
    if (!from || from.id !== e.pointerId) return;
    held.current = null;
    if (from.last && !cancelled) onCommit(from.last);
    onChange(null);
  };

  const grips = (handle: Handle | null) => ({
    onPointerDown: (e: React.PointerEvent) => start(e, handle),
    onPointerMove: move,
    onPointerUp: (e: React.PointerEvent) => end(e),
    onPointerCancel: (e: React.PointerEvent) => end(e, true),
  });

  return (
    <div
      ref={ref}
      className={`select-box${shape && isLine(shape.kind) ? ' is-line' : ''}`}
      aria-hidden="true"
      hidden={!box}
      style={box ? { left: box.left - pad, top: box.top - pad, width: box.width + 2 * pad, height: box.height + 2 * pad, transform: rotate ? `rotate(${rotate}deg)` : undefined } : undefined}
    >
      <div className="select-move" data-testid="select-move" onPointerDown={onStartDrag} onPointerMove={onMoveDrag} onPointerUp={onEndDrag} onPointerCancel={onCancelDrag} onClick={onPick} />
      {handles.map((h) => {
        const corner = h.x !== 0 && h.y !== 0;
        const end = !shape || isLine(shape.kind);
        return (
          <span
            key={`${h.x}${h.y}`}
            className={corner || end ? 'select-handle' : `select-side ${h.x ? 'is-tall' : 'is-wide'}`}
            data-handle={`${h.x},${h.y}`}
            style={{ left: `${(h.x + 1) * 50}%`, top: `${(h.y + 1) * 50}%`, cursor: shape && isLine(shape.kind) ? 'crosshair' : cursorOf(h, rotate) }}
            {...grips(h)}
          />
        );
      })}
      {shape && !isLine(shape.kind) && <span className="select-turn" title="Turn" {...grips(null)} />}
      <span className="select-label tabular" style={rotate ? { transform: `rotate(${-rotate}deg)` } : undefined} translate="no">
        {label}
        {shape && <span>{isLine(shape.kind) ? ` ${Math.round(shape.width)}` : ` ${Math.round(shape.width)} × ${Math.round(shape.height)}`}</span>}
      </span>
    </div>
  );
}

/** Lies over the phone while a shape tool is on: drag to draw, or click for the usual size. */
export function DrawSurface({
  kind,
  contentRef,
  scale,
  theme,
  onDraw,
}: {
  kind: ShapeKind;
  contentRef: React.RefObject<HTMLDivElement | null>;
  scale: number;
  theme: Theme;
  /** Offsets from the top middle of the page, where a pinned element starts. */
  onDraw: (shape: Shape, at: { offsetX: number; offsetY: number }) => void;
}) {
  const from = useRef<{ x: number; y: number; id: number } | null>(null);
  const [drawn, setDrawn] = useState<PlacedShape | null>(null);

  /** A point on the page's content, in phone pixels. It starts in the part people see. */
  const pointAt = (e: React.PointerEvent, inside: boolean) => {
    const page = contentRef.current!.getBoundingClientRect();
    const seen = contentRef.current!.parentElement!.getBoundingClientRect();
    const x = inside ? Math.max(seen.left, Math.min(seen.right, e.clientX)) : e.clientX;
    const y = inside ? Math.max(seen.top, Math.min(seen.bottom, e.clientY)) : e.clientY;
    return { x: (x - page.left) / scale, y: (y - page.top) / scale };
  };
  const placed = (e: React.PointerEvent) => drawShape(kind, from.current!, pointAt(e, false), { even: e.shiftKey, middle: e.altKey });

  const [origin, setOrigin] = useState({ left: 0, top: 0 });

  return (
    <div
      className="draw-surface"
      aria-hidden="true"
      onPointerDown={(e) => {
        if (e.button !== 0 || !contentRef.current) return;
        e.preventDefault();
        const page = contentRef.current.getBoundingClientRect();
        const own = e.currentTarget.getBoundingClientRect();
        setOrigin({ left: page.left - own.left, top: page.top - own.top });
        from.current = { ...pointAt(e, true), id: e.pointerId };
        e.currentTarget.setPointerCapture(e.pointerId);
      }}
      onPointerMove={(e) => {
        if (from.current?.id !== e.pointerId) return;
        const to = pointAt(e, false);
        if (Math.hypot(to.x - from.current.x, to.y - from.current.y) >= 4) setDrawn(placed(e));
      }}
      onPointerUp={(e) => {
        if (from.current?.id !== e.pointerId) return;
        const { shape, center } = placed(e);
        from.current = null;
        setDrawn(null);
        onDraw(shape, offsetsOn(contentRef.current!, center, shape));
      }}
      onPointerCancel={() => {
        from.current = null;
        setDrawn(null);
      }}
    >
      {drawn && (
        <div style={{ position: 'absolute', ...origin, transform: `scale(${scale})`, transformOrigin: 'top left' }}>
          <div style={{ position: 'absolute', left: drawn.center.x - drawn.shape.width / 2, top: drawn.center.y - drawn.shape.height / 2 }}>
            <ShapeArt shape={drawn.shape} theme={theme} />
          </div>
        </div>
      )}
      <span className="sr-only">{`Draw: ${shapeLabel(kind)}`}</span>
    </div>
  );
}
