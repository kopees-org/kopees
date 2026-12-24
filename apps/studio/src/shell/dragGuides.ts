import type { DragComputeResult } from './dragSnap';

/** The layer the guides are drawn on. It covers the phone's screen, so nothing shows outside it. */
export interface GuideLayer {
  el: HTMLElement;
  scale: number;
  /** From the layer's start to the phone's screen: less than a pixel. */
  offsetX: number;
  offsetY: number;
}

/** Lays the guides' layer over the phone's screen. Unlike the phone it isn't scaled, so lines stay sharp. */
export function placeGuideLayer(el: HTMLElement, screenRect: DOMRect, scale: number, radius: number): GuideLayer {
  const box = el.parentElement!.getBoundingClientRect();
  // The layer starts on a whole pixel of the user's screen, and everything in it is placed in whole pixels.
  const start = { left: wholePixel(screenRect.left), top: wholePixel(screenRect.top) };
  el.style.left = `${start.left - box.left}px`;
  el.style.top = `${start.top - box.top}px`;
  el.style.width = `${screenRect.width}px`;
  el.style.height = `${screenRect.height}px`;
  el.style.borderRadius = `${radius * scale}px`;
  return { el, scale, offsetX: screenRect.left - start.left, offsetY: screenRect.top - start.top };
}

function wholePixel(at: number): number {
  const dpr = window.devicePixelRatio || 1;
  return Math.round(at * dpr) / dpr;
}

type Bounds = Pick<DOMRect, 'left' | 'top' | 'right' | 'bottom'>;

/** A wrapper that only places its one child, and shows nothing itself. */
function onlyChild(el: Element): Element | null {
  const child = el.children.length === 1 ? el.children[0] : undefined;
  if (!child || [...el.childNodes].some((n) => n.nodeType === Node.TEXT_NODE && n.textContent?.trim())) return null;
  const css = getComputedStyle(el);
  const clear = css.backgroundColor === 'transparent' || css.backgroundColor === 'rgba(0, 0, 0, 0)' || css.backgroundColor === '';
  const plain = clear && ['', 'none'].includes(css.backgroundImage) && ['', 'none'].includes(css.boxShadow);
  return plain && !parseFloat(css.borderTopWidth) && !parseFloat(css.borderLeftWidth) ? child : null;
}

/**
 * What people see of an element, in window pixels: a badge without the empty row around it, and a drawing
 * without its empty margin. Guides and gaps are measured from here, so they touch what's on the screen.
 */
export function drawnBounds(zone: HTMLElement): Bounds {
  let el: Element = zone.querySelector(':scope > .zone-preview-inert') ?? zone;
  let bounds: Bounds = zone.getBoundingClientRect();
  for (let child = onlyChild(el); child && el.tagName !== 'svg'; child = onlyChild(el)) {
    const r = child.getBoundingClientRect();
    if (r.width <= 0 || r.height <= 0) break;
    el = child;
    bounds = inside(r, bounds);
  }
  if (el.tagName !== 'svg') return bounds;
  const shapes = [...el.children]
    .filter((c) => !['defs', 'title', 'style'].includes(c.tagName))
    .map((c) => c.getBoundingClientRect())
    .filter((r) => r.width > 0 && r.height > 0);
  if (shapes.length === 0) return bounds;
  const drawing: Bounds = {
    left: Math.min(...shapes.map((r) => r.left)),
    top: Math.min(...shapes.map((r) => r.top)),
    right: Math.max(...shapes.map((r) => r.right)),
    bottom: Math.max(...shapes.map((r) => r.bottom)),
  };
  return inside(drawing, bounds);
}

/** The part of `a` inside `b`, or `b` when they don't meet. */
function inside(a: Bounds, b: Bounds): Bounds {
  const cut = {
    left: Math.max(a.left, b.left),
    top: Math.max(a.top, b.top),
    right: Math.min(a.right, b.right),
    bottom: Math.min(a.bottom, b.bottom),
  };
  return cut.right > cut.left && cut.bottom > cut.top ? cut : b;
}

export function clearGuides(el: HTMLElement | null): void {
  el?.replaceChildren();
}

/** Draws the guides of one frame. Written straight to the page: React doesn't render during a drag. */
export function drawGuides(layer: GuideLayer, { guidesX, guidesY, ownX, ownY, gaps, box }: DragComputeResult): void {
  const x = (at: number) => wholePixel(layer.offsetX + at * layer.scale);
  const y = (at: number) => wholePixel(layer.offsetY + at * layer.scale);
  const add = (className: string, left: number, top: number) => {
    const el = document.createElement('div');
    el.className = className;
    el.style.transform = `translate3d(${left}px, ${top}px, 0)`;
    return el;
  };
  const frame = add('drag-box', x(box.left), y(box.top));
  frame.style.width = `${x(box.left + box.width) - x(box.left)}px`;
  frame.style.height = `${y(box.top + box.height) - y(box.top)}px`;
  layer.el.replaceChildren(
    ...ownX.map((at) => add('drag-guide is-vertical is-own', x(at), 0)),
    ...ownY.map((at) => add('drag-guide is-horizontal is-own', 0, y(at))),
    ...guidesX.map((at) => add('drag-guide is-vertical', x(at), 0)),
    ...guidesY.map((at) => add('drag-guide is-horizontal', 0, y(at))),
    frame,
    ...gaps.map(({ axis, from, to, at }) => {
      const across = axis === 'x';
      const el = across ? add('drag-gap is-horizontal', x(from), y(at)) : add('drag-gap is-vertical', x(at), y(from));
      // From one element's edge to the other's, so the marker's ends touch both.
      if (across) el.style.width = `${x(to) - x(from)}px`;
      else el.style.height = `${y(to) - y(from)}px`;
      const label = document.createElement('span');
      label.textContent = String(Math.round(to - from));
      el.append(label);
      return el;
    }),
  );
}
