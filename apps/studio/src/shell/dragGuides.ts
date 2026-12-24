import type { DragComputeResult, GapMark, RectBox } from './dragSnap';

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

/**
 * What people see of an element, in window pixels: a badge without the empty row around it, a drawing without
 * its empty margin, and text from the top of its letters to the bottom. Guides and gaps are measured from here,
 * so they touch what's on the screen.
 */
export function drawnBounds(zone: HTMLElement): Bounds {
  const parts = [...zone.children].filter((c) => !c.matches('.zone-move-btn, .zone-pill-bar'));
  return (paints(zone) ? null : union(parts.map(drawn))) ?? zone.getBoundingClientRect();
}

function drawn(el: Element): Bounds | null {
  const rect = el.getBoundingClientRect();
  if (el.tagName === 'svg') {
    const shapes = [...el.children].filter((c) => !['defs', 'title', 'style'].includes(c.tagName));
    return cut(union(shapes.map((c) => solid(c.getBoundingClientRect()))) ?? rect, rect);
  }
  if (['IMG', 'VIDEO', 'CANVAS', 'INPUT'].includes(el.tagName) || paints(el)) return solid(rect);
  const hasText = [...el.childNodes].some((n) => n.nodeType === Node.TEXT_NODE && n.textContent?.trim());
  const inside = hasText ? letters(el) : union([...el.children].map(drawn));
  return inside && getComputedStyle(el).overflow !== 'visible' ? cut(inside, rect) : inside;
}

/** Whether the element has a surface of its own, such as a card or a button. */
function paints(el: Element): boolean {
  const css = getComputedStyle(el);
  return (
    !['transparent', 'rgba(0, 0, 0, 0)'].includes(css.backgroundColor) ||
    css.backgroundImage !== 'none' ||
    parseFloat(css.borderTopWidth) > 0 ||
    parseFloat(css.borderLeftWidth) > 0
  );
}

/** Text from the top of the first line's letters to the bottom of the last line's. */
function letters(el: Element): Bounds | null {
  const pen = document.createElement('canvas').getContext('2d');
  const lines: { rect: Bounds; text: string; font: Element }[] = [];
  const walker = document.createTreeWalker(el, NodeFilter.SHOW_TEXT);
  const range = document.createRange();
  for (let node = walker.nextNode(); node; node = walker.nextNode()) {
    const text = node.textContent ?? '';
    for (let i = 0; i < text.length; i++) {
      if (!text[i]!.trim()) continue;
      range.setStart(node, i);
      range.setEnd(node, i + 1);
      const r = solid(range.getBoundingClientRect());
      if (!r) continue;
      const line = lines[lines.length - 1];
      if (line && line.font === node.parentElement && Math.abs(line.rect.top - r.top) < 1) {
        line.text += text[i];
        line.rect = union([line.rect, r])!;
      } else {
        lines.push({ rect: r, text: text[i]!, font: node.parentElement! });
      }
    }
  }
  return union(
    lines.map(({ rect, text, font }) => {
      if (!pen) return rect;
      const css = getComputedStyle(font);
      pen.font = `${css.fontStyle} ${css.fontWeight} ${css.fontSize} ${css.fontFamily}`;
      const m = pen.measureText(css.textTransform === 'uppercase' ? text.toUpperCase() : text);
      // The browser's box for a line runs from the font's highest point to its lowest.
      const px = (rect.bottom - rect.top) / (m.fontBoundingBoxAscent + m.fontBoundingBoxDescent);
      const baseline = rect.top + m.fontBoundingBoxAscent * px;
      if (!Number.isFinite(baseline)) return rect;
      return {
        ...edges(rect),
        top: baseline - m.actualBoundingBoxAscent * px,
        bottom: baseline + m.actualBoundingBoxDescent * px,
      };
    }),
  );
}

function edges({ left, top, right, bottom }: Bounds): Bounds {
  return { left, top, right, bottom };
}

function solid(r: Bounds): Bounds | null {
  return r.right > r.left && r.bottom > r.top ? edges(r) : null;
}

function union(all: (Bounds | null)[]): Bounds | null {
  return all.reduce(
    (sum, r) =>
      sum && r
        ? {
            left: Math.min(sum.left, r.left),
            top: Math.min(sum.top, r.top),
            right: Math.max(sum.right, r.right),
            bottom: Math.max(sum.bottom, r.bottom),
          }
        : (sum ?? r),
    null,
  );
}

/** The part of `a` inside `b`. */
function cut(a: Bounds, b: Bounds): Bounds | null {
  return solid({
    left: Math.max(a.left, b.left),
    top: Math.max(a.top, b.top),
    right: Math.min(a.right, b.right),
    bottom: Math.min(a.bottom, b.bottom),
  });
}

export function clearGuides(el: HTMLElement | null): void {
  el?.replaceChildren();
}

/** Draws the guides of one frame. Written straight to the page: React doesn't render during a drag. */
export function drawGuides(
  layer: GuideLayer,
  { guidesX, guidesY, ownX, ownY, gaps, box }: DragComputeResult,
  siblings: RectBox[],
): void {
  const x = (at: number) => wholePixel(layer.offsetX + at * layer.scale);
  const y = (at: number) => wholePixel(layer.offsetY + at * layer.scale);
  const add = (className: string, left: number, top: number) => {
    const el = document.createElement('div');
    el.className = className;
    el.style.transform = `translate3d(${left}px, ${top}px, 0)`;
    return el;
  };
  const outline = (className: string, b: RectBox) => {
    const el = add(className, x(b.left), y(b.top));
    el.style.width = `${x(b.left + b.width) - x(b.left)}px`;
    el.style.height = `${y(b.top + b.height) - y(b.top)}px`;
    return el;
  };
  layer.el.replaceChildren(
    ...ownX.map((at) => add('drag-guide is-vertical is-own', x(at), 0)),
    ...ownY.map((at) => add('drag-guide is-horizontal is-own', 0, y(at))),
    ...guidesX.map((at) => add('drag-guide is-vertical', x(at), 0)),
    ...guidesY.map((at) => add('drag-guide is-horizontal', 0, y(at))),
    // The elements a gap is measured to, so its marker visibly ends on them.
    ...siblings.filter((b) => gaps.some((g) => touches(g, b))).map((b) => outline('drag-box is-measured', b)),
    outline('drag-box', box),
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

function touches({ axis, from, to, at }: GapMark, b: RectBox): boolean {
  const [start, size, across, depth] = axis === 'x' ? [b.left, b.width, b.top, b.height] : [b.top, b.height, b.left, b.width];
  const beside = Math.abs(start + size - from) < 0.01 || Math.abs(start - to) < 0.01;
  return beside && at >= across && at <= across + depth;
}
