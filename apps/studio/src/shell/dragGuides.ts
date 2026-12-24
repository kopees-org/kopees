import type { DragComputeResult } from './dragSnap';

/** The layer the guides are drawn on, measured once when a drag starts. */
export interface GuideLayer {
  el: HTMLElement;
  /** Where the phone's screen starts on the layer, in pixels on the user's screen. */
  left: number;
  top: number;
  scale: number;
}

/**
 * Lays the guides' layer over the visible part of the canvas, so lines reach past the phone
 * without making the canvas scroll.
 */
export function placeGuideLayer(el: HTMLElement, screenRect: DOMRect, scale: number): GuideLayer {
  const box = el.parentElement!.getBoundingClientRect();
  const canvas = (el.closest('.center-stage') ?? el.parentElement!).getBoundingClientRect();
  el.style.left = `${canvas.left - box.left}px`;
  el.style.top = `${canvas.top - box.top}px`;
  el.style.width = `${canvas.width}px`;
  el.style.height = `${canvas.height}px`;
  return { el, left: screenRect.left - canvas.left, top: screenRect.top - canvas.top, scale };
}

export function clearGuides(el: HTMLElement | null): void {
  el?.replaceChildren();
}

/** Draws the guides of one frame. Written straight to the page: React doesn't render during a drag. */
export function drawGuides(layer: GuideLayer, { guidesX, guidesY, gaps }: Pick<DragComputeResult, 'guidesX' | 'guidesY' | 'gaps'>): void {
  const x = (at: number) => Math.round(layer.left + at * layer.scale);
  const y = (at: number) => Math.round(layer.top + at * layer.scale);
  const add = (className: string, transform: string) => {
    const el = document.createElement('div');
    el.className = className;
    el.style.transform = transform;
    return el;
  };
  layer.el.replaceChildren(
    ...guidesX.map((at) => add('drag-guide is-vertical', `translate3d(${x(at)}px, 0, 0)`)),
    ...guidesY.map((at) => add('drag-guide is-horizontal', `translate3d(0, ${y(at)}px, 0)`)),
    ...gaps.map(({ axis, from, to, at }) => {
      const across = axis === 'x';
      const el = add(`drag-gap ${across ? 'is-horizontal' : 'is-vertical'}`, `translate3d(${across ? x(from) : x(at)}px, ${across ? y(at) : y(from)}px, 0)`);
      el.style[across ? 'width' : 'height'] = `${(to - from) * layer.scale}px`;
      const label = document.createElement('span');
      label.textContent = String(Math.round(to - from));
      el.append(label);
      return el;
    }),
  );
}
