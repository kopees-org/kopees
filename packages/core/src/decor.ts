import type { DecorItem, DecorPattern } from './schema.js';
import type { IllustrationShape, ShapeColor } from './visuals.js';

/** The shapes of a pattern behind a screen of this size, back to front. */
export function patternShapes(pattern: DecorPattern, width: number, height: number, color: ShapeColor): IllustrationShape[] {
  const dot = (cx: number, cy: number, r: number, opacity = 1): IllustrationShape => ({ kind: 'oval', cx, cy, rx: r, ry: r, fill: color, opacity });
  const count = (n: number) => Array.from({ length: Math.max(0, Math.ceil(n)) }, (_, i) => i);

  switch (pattern) {
    case 'none':
      return [];
    case 'sunburst': {
      const rays = 14;
      const length = Math.hypot(width, height);
      const base = 2 * length * Math.tan(Math.PI / rays / 2);
      return count(rays).map((i) => ({ kind: 'triangle', x: width / 2, y: height * 0.36, length, base, rotate: (i * 360) / rays, fill: color }));
    }
    case 'dots': {
      const gap = width / 9;
      return count(height / gap).flatMap((row) => count(9).map((col) => dot((col + 0.5) * gap, (row + 0.5) * gap, 2)));
    }
    case 'grid': {
      const gap = width / 8;
      return [
        ...count(7).map((i): IllustrationShape => ({ kind: 'rect', x: (i + 1) * gap - 0.5, y: 0, width: 1, height, radius: 0, fill: color })),
        ...count(height / gap).map((i): IllustrationShape => ({ kind: 'rect', x: 0, y: (i + 0.5) * gap - 0.5, width, height: 1, radius: 0, fill: color })),
      ];
    }
    case 'checker': {
      const size = width / 6;
      return count(height / size).flatMap((row) =>
        count(3).map((i): IllustrationShape => ({ kind: 'rect', x: (i * 2 + (row % 2)) * size, y: row * size, width: size, height: size, radius: 0, fill: color })),
      );
    }
    case 'blobs':
      return [dot(width * 0.98, height * 0.06, width * 0.42), dot(width * 0.02, height * 0.44, width * 0.26, 0.7), dot(width * 0.86, height * 0.97, width * 0.5, 0.85)];
    case 'rings':
      return [0.95, 0.72, 0.5, 0.3].map((r) => ({ kind: 'oval', cx: width / 2, cy: height * 0.36, rx: width * r, ry: width * r, fill: color, opacity: 0.28 }));
    case 'hills':
      return [
        { kind: 'oval', cx: width * 0.12, cy: height * 1.02, rx: width * 0.75, ry: height * 0.26, fill: color, opacity: 0.45 },
        { kind: 'oval', cx: width * 0.92, cy: height * 1.06, rx: width * 0.8, ry: height * 0.26, fill: color, opacity: 0.7 },
        { kind: 'oval', cx: width * 0.4, cy: height * 1.16, rx: width, ry: height * 0.26, fill: color },
      ];
    case 'arch':
      return [{ kind: 'oval', cx: width / 2, cy: height * 0.46 + width * 1.1, rx: width * 1.1, ry: width * 1.1, fill: color }];
    case 'stripes': {
      const gap = width / 5;
      return count(3).map((i) => ({ kind: 'rect', x: i * 2 * gap, y: 0, width: gap, height, radius: 0, fill: color }));
    }
  }
}

/** One sticker's own way of moving, so a group doesn't move as one. The same on every phone and in Studio. */
export interface StickerPath {
  /** Milliseconds for one round. */
  duration: number;
  /** Where in the round it starts, 0 to 1. */
  phase: number;
  /** Points it moves sideways, and turns in degrees, on the way. */
  sway: number;
  turn: number;
}

export function stickerPath(item: Pick<DecorItem, 'y' | 'size'>, index: number, motion: 'float' | 'fall' | 'rise', speed: number): StickerPath {
  const odd = index % 2 === 0 ? 1 : -1;
  // Steps of the golden ratio spread any number of stickers evenly.
  const spread = (index * 0.618034) % 1;
  if (motion === 'float') return { duration: (2600 + spread * 1800) / speed, phase: spread, sway: 5 * odd, turn: 4 * odd };
  // Big ones are nearer, so they pass faster.
  const near = Math.min(1, item.size / 110);
  return { duration: (11500 - near * 4500 + spread * 1500) / speed, phase: Math.max(0, Math.min(1, item.y / 100)), sway: (10 + spread * 16) * odd, turn: (40 + spread * 70) * odd };
}

/** What a sticker is. `none` is a built-in name this version doesn't know. */
export function stickerKind(sticker: string, known: Record<string, unknown>): 'drawn' | 'image' | 'emoji' | 'none' {
  if (Object.prototype.hasOwnProperty.call(known, sticker)) return 'drawn';
  if (/^https:\/\//i.test(sticker)) return 'image';
  // Not `\p{…}`: the engine on phones doesn't read it in every version.
  return /[a-z_:/]/i.test(sticker) || sticker.length > 16 ? 'none' : 'emoji';
}

/**
 * A PNG by its address, so probably a cut-out with nothing behind it. Answer tiles leave out the
 * white edge that other pictures get.
 */
export function isCutout(sticker: string): boolean {
  return /^https:\/\/[^?#]+\.png([?#]|$)/i.test(sticker);
}

/** Dark or light text, whichever is easier to read on a color. */
export function readableOn(hex: string): '#17181A' | '#FFFFFF' {
  const full = hex.length === 4 ? [...hex.slice(1)].map((c) => c + c).join('') : hex.slice(1);
  const [r, g, b] = [0, 2, 4].map((i) => {
    const c = parseInt(full.slice(i, i + 2), 16) / 255;
    return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  });
  const light = 0.2126 * r! + 0.7152 * g! + 0.0722 * b!;
  return (light + 0.05) / 0.0587 >= 1.05 / (light + 0.05) ? '#17181A' : '#FFFFFF';
}

/** Cards for a drifting row or column: enough copies in a row that its end is never seen. */
export function driftOrder<T>(items: T[], lane: number, least: number): T[] {
  const from = Math.floor((items.length * lane) / 2) % items.length;
  const turned = [...items.slice(from), ...items.slice(0, from)];
  return Array.from({ length: Math.ceil(least / items.length) }, () => turned).flat();
}
