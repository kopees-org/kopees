import React, { useRef } from 'react';
import { clampPanelWidth, PANEL_LIMITS, type PanelSide } from './panelLayout';

export interface PanelResizerProps {
  side: PanelSide;
  width: number;
  /** The element whose `--shell-{side}-w` variable sizes the panel; written live while dragging. */
  targetRef: React.RefObject<HTMLElement | null>;
  /** Called once per finished drag or key press, with the clamped width. */
  onCommit: (width: number) => void;
}

/**
 * A drag handle on a side panel's inner edge (role="separator"). Dragging writes the CSS variable
 * directly once per frame, so React doesn't re-render the editor on every pointer move; the width is
 * committed on release. Arrow keys resize by 8px (32px with Shift); Home resets.
 */
export function PanelResizer({ side, width, targetRef, onCommit }: PanelResizerProps) {
  const drag = useRef<{ startX: number; startW: number; latest: number; frame: number } | null>(null);
  const variable = `--shell-${side}-w`;
  const direction = side === 'left' ? 1 : -1;
  const { min, max, initial } = PANEL_LIMITS[side];

  const apply = (w: number) => targetRef.current?.style.setProperty(variable, `${w}px`);

  const onPointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if (e.button !== 0) return;
    e.preventDefault();
    e.currentTarget.setPointerCapture(e.pointerId);
    drag.current = { startX: e.clientX, startW: width, latest: width, frame: 0 };
    document.body.classList.add('is-resizing-panel');
  };

  const onPointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    const d = drag.current;
    if (!d) return;
    d.latest = clampPanelWidth(side, d.startW + (e.clientX - d.startX) * direction);
    if (d.frame) return;
    d.frame = requestAnimationFrame(() => {
      if (!drag.current) return;
      drag.current.frame = 0;
      apply(drag.current.latest);
    });
  };

  const end = () => {
    const d = drag.current;
    if (!d) return;
    if (d.frame) cancelAnimationFrame(d.frame);
    drag.current = null;
    document.body.classList.remove('is-resizing-panel');
    apply(d.latest);
    if (d.latest !== width) onCommit(d.latest);
  };

  const onKeyDown = (e: React.KeyboardEvent<HTMLDivElement>) => {
    const step = e.shiftKey ? 32 : 8;
    let next: number | null = null;
    if (e.key === 'ArrowLeft') next = width - step * direction;
    else if (e.key === 'ArrowRight') next = width + step * direction;
    else if (e.key === 'Home') next = initial;
    if (next === null) return;
    e.preventDefault();
    onCommit(clampPanelWidth(side, next));
  };

  return (
    <div
      className={`panel-resizer ${side}`}
      role="separator"
      tabIndex={0}
      aria-orientation="vertical"
      aria-label={side === 'left' ? 'Resize left panel' : 'Resize right panel'}
      aria-valuemin={min}
      aria-valuemax={max}
      aria-valuenow={width}
      title="Drag to resize. Double-click to reset."
      onPointerDown={onPointerDown}
      onPointerMove={onPointerMove}
      onPointerUp={end}
      onPointerCancel={end}
      onDoubleClick={() => onCommit(initial)}
      onKeyDown={onKeyDown}
    />
  );
}
