import type { DragComputeResult } from './dragSnap';

/** The layer the guides are drawn on. It covers the phone's screen, so nothing shows outside it. */
export interface GuideLayer {
  el: HTMLElement;
  scale: number;
}

/** Lays the guides' layer over the phone's screen. Unlike the phone it isn't scaled, so lines stay sharp. */
export function placeGuideLayer(el: HTMLElement, screenRect: DOMRect, scale: number, radius: number): GuideLayer {
  const box = el.parentElement!.getBoundingClientRect();
  el.style.left = `${screenRect.left - box.left}px`;
  el.style.top = `${screenRect.top - box.top}px`;
  el.style.width = `${screenRect.width}px`;
  el.style.height = `${screenRect.height}px`;
  el.style.borderRadius = `${radius * scale}px`;
  return { el, scale };
}

export function clearGuides(el: HTMLElement | null): void {
  el?.replaceChildren();
}

/** Draws the guides of one frame. Written straight to the page: React doesn't render during a drag. */
export function drawGuides(layer: GuideLayer, { guidesX, guidesY, ownX, ownY, gaps }: DragComputeResult): void {
  const px = (at: number) => Math.round(at * layer.scale);
  const add = (className: string, transform: string) => {
    const el = document.createElement('div');
    el.className = className;
    el.style.transform = transform;
    return el;
  };
  layer.el.replaceChildren(
    ...ownX.map((at) => add('drag-guide is-vertical is-own', `translate3d(${px(at)}px, 0, 0)`)),
    ...ownY.map((at) => add('drag-guide is-horizontal is-own', `translate3d(0, ${px(at)}px, 0)`)),
    ...guidesX.map((at) => add('drag-guide is-vertical', `translate3d(${px(at)}px, 0, 0)`)),
    ...guidesY.map((at) => add('drag-guide is-horizontal', `translate3d(0, ${px(at)}px, 0)`)),
    ...gaps.map(({ axis, from, to, at }) => {
      const across = axis === 'x';
      const el = add(`drag-gap ${across ? 'is-horizontal' : 'is-vertical'}`, `translate3d(${px(across ? from : at)}px, ${px(across ? at : from)}px, 0)`);
      el.style[across ? 'width' : 'height'] = `${(to - from) * layer.scale}px`;
      const label = document.createElement('span');
      label.textContent = String(Math.round(to - from));
      el.append(label);
      return el;
    }),
  );
}
