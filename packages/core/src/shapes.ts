import type { Block, Shape } from './schema.js';
import type { IllustrationShape } from './visuals.js';

/** Without its see-through part: pieces of one shape overlap, and would show where they do. */
const solid = (hex: string): string => (hex.length === 9 ? hex.slice(0, 7) : hex);

/** Points of a closed outline, back to the first one. */
const closed = (points: Array<[number, number]>, color: string, width: number): IllustrationShape => ({ kind: 'line', points: [...points, points[0]!], color, width });

/**
 * A shape as pieces to draw in its box, back to front, before it's turned. Empty for a kind this
 * version doesn't know. Every SDK and Studio draw these same pieces.
 */
export function shapePieces(shape: Shape): IllustrationShape[] {
  const { width: w, height: h } = shape;
  const fill = shape.filled ? solid(shape.color ?? 'accent') : undefined;
  const line = shape.strokeWidth;
  const stroke = line > 0 ? solid(shape.strokeColor ?? shape.color ?? 'accent') : undefined;
  // The outline stays inside the box.
  const inset = Math.min(line, w, h) / 2;
  const cx = w / 2;
  const cy = h / 2;
  const outline = (points: Array<[number, number]>): IllustrationShape[] => (stroke ? [closed(points, stroke, line)] : []);
  /** Corners on a circle around the middle, the first one at the top. */
  const around = (count: number, radius: number, from = 0): Array<[number, number]> =>
    Array.from({ length: count }, (_, i) => {
      const turn = ((from + (i * 360) / count) * Math.PI) / 180;
      return [cx + Math.sin(turn) * radius, cy - Math.cos(turn) * radius];
    });
  const r = Math.max(0, Math.min(w, h) / 2 - inset);

  switch (shape.kind) {
    case 'rectangle':
      return [{ kind: 'rect', x: inset, y: inset, width: w - inset * 2, height: h - inset * 2, radius: Math.max(0, Math.min(shape.radius, w / 2, h / 2) - inset), fill, ...(stroke ? { stroke, strokeWidth: line } : {}) }];
    case 'ellipse':
      return [{ kind: 'oval', cx, cy, rx: cx - inset, ry: cy - inset, fill, ...(stroke ? { stroke, strokeWidth: line } : {}) }];
    case 'triangle': {
      const base = w - inset * 2;
      const length = h - inset * 2;
      return [
        ...(fill ? [{ kind: 'triangle', x: cx, y: inset, length, base, fill } as const] : []),
        ...outline([[cx, inset], [cx + base / 2, inset + length], [cx - base / 2, inset + length]]),
      ];
    }
    case 'diamond': {
      const side = r * Math.SQRT2;
      return [
        ...(fill ? [{ kind: 'rect', x: cx - side / 2, y: cy - side / 2, width: side, height: side, radius: 0, rotate: 45, fill } as const] : []),
        ...outline(around(4, r)),
      ];
    }
    case 'hexagon': {
      // Three bars across each other cover it without a seam.
      const tall = r * Math.sqrt(3);
      return [
        ...(fill ? [0, 60, 120].map((rotate) => ({ kind: 'rect', x: cx - r / 2, y: cy - tall / 2, width: r, height: tall, radius: 0, rotate, fill }) as const) : []),
        ...outline(around(6, r, 30)),
      ];
    }
    case 'star': {
      // Five triangles, one from each tip to the two dents past the middle.
      const tips = around(5, r);
      const tenth = Math.PI / 5;
      const inner = (r * Math.cos(2 * tenth)) / Math.cos(tenth);
      const dents = around(5, inner, 36);
      return [
        ...(fill ? tips.map(([x, y], i) => ({ kind: 'triangle', x, y, length: r + inner * Math.cos(2 * tenth), base: 2 * inner * Math.sin(2 * tenth), rotate: i * 72, fill }) as const) : []),
        ...outline(tips.flatMap((tip, i) => [tip, dents[i]!])),
      ];
    }
    case 'line':
    case 'arrow': {
      const color = solid(shape.color ?? shape.strokeColor ?? 'accent');
      const width = Math.min(line || 3, h);
      const from = width / 2;
      const to = w - width / 2;
      const head = Math.max(0, Math.min(h / 2 - from, w / 2));
      const pieces: IllustrationShape[] = [{ kind: 'line', points: [[from, cy], [to, cy]], color, width }];
      if (shape.kind === 'arrow') pieces.push({ kind: 'line', points: [[to - head, cy - head], [to, cy], [to - head, cy + head]], color, width });
      return pieces;
    }
    default:
      return [];
  }
}

/** Whether a shape is drawn with its gradient. Other kinds are made of several pieces, and use the color. */
export const hasGradient = (shape: Shape): boolean => Boolean(shape.gradient && shape.filled && (shape.kind === 'rectangle' || shape.kind === 'ellipse'));

/**
 * How near an element is, among those in its part of the screen (header, content or footer). The
 * main button is at 0. Equal ones lie in the order of the list, the last one in front.
 */
export function elementLayer(block: Pick<Block, 'slot' | 'layout'>): number {
  const { layout } = block;
  if (layout?.layer !== undefined) return layout.layer;
  if ((block.slot ?? 'body') === 'body' && layout && layout.verticalAlign !== 'flow') return 10;
  return layout && (layout.offsetX !== 0 || layout.offsetY !== 0) ? 2 : 0;
}
