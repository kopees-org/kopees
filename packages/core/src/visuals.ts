import type { BackgroundFill, Icon3DName, IllustrationName } from './schema.js';

/**
 * What the built-in pictures and gradients look like. Studio's preview and the SDK both draw
 * from here, so a flow looks the same on a phone as it did in Studio.
 */

function channels(hex: string): number[] {
  const clean = hex.replace('#', '');
  const full = clean.length === 3 ? [...clean].map((c) => c + c).join('') : clean;
  return [0, 2, 4].map((i) => parseInt(full.slice(i, i + 2), 16) || 0);
}

function rgba(hex: string, opacity: number): string {
  return `rgba(${channels(hex).join(', ')}, ${Math.max(0, Math.min(1, opacity / 100))})`;
}

/** A background as a CSS value. Browsers and React Native's `backgroundImage` both take the gradients. */
export function backgroundFillCss(fill: BackgroundFill): string {
  if (fill.kind === 'solid') return fill.color;
  const stops = [...fill.stops]
    .sort((a, b) => a.position - b.position)
    .map((s) => `${rgba(s.color, s.opacity)} ${s.position}%`)
    .join(', ');
  return fill.kind === 'radial' ? `radial-gradient(circle at 50% 25%, ${stops})` : `linear-gradient(${fill.angle}deg, ${stops})`;
}

/** The shade over a full-screen photo: light at the top, so the photo shows, and full strength at the bottom, behind the text. */
export function mediaShadeCss(overlayOpacity: number): string {
  if (overlayOpacity <= 0) return 'linear-gradient(180deg, rgba(0, 0, 0, 0) 0%, rgba(0, 0, 0, 0) 100%)';
  const full = overlayOpacity / 100;
  return `linear-gradient(180deg, rgba(0, 0, 0, ${Math.max(0.12, full * 0.55).toFixed(2)}) 0%, rgba(0, 0, 0, ${full}) 100%)`;
}

/** The tile behind each 3D icon, from its top left to its bottom right corner. */
export const ICON_3D_COLORS: Record<Icon3DName, { from: string; to: string; edge: string }> = {
  rocket: { from: '#4ADE80', to: '#166534', edge: '#BBF7D0' },
  shield: { from: '#34D399', to: '#065F46', edge: '#A7F3D0' },
  sparkle: { from: '#FBBF24', to: '#B45309', edge: '#FEF08A' },
  trophy: { from: '#F59E0B', to: '#92400E', edge: '#FDE68A' },
  bell: { from: '#60A5FA', to: '#1D4ED8', edge: '#BFDBFE' },
  brain: { from: '#C084FC', to: '#6B21A8', edge: '#E9D5FF' },
  flame: { from: '#FB923C', to: '#C2410C', edge: '#FED7AA' },
  heart: { from: '#F472B6', to: '#9D174D', edge: '#FBCFE8' },
  compass: { from: '#2DD4BF', to: '#115E59', edge: '#99F6E4' },
  crown: { from: '#FACC15', to: '#A16207', edge: '#FEF9C3' },
  chart: { from: '#4ADE80', to: '#15803D', edge: '#DCFCE7' },
  lock: { from: '#94A3B8', to: '#334155', edge: '#E2E8F0' },
};

/** `primary` and `accent` are the theme's. `blend` goes from the accent to a darker one. Anything else is a hex color. */
export type ShapeColor = 'primary' | 'accent' | 'blend' | (string & {});

/** The dark end of `blend`. Not the theme's primary, which can be white and would hide the white check marks. */
export function darkerAccent(accent: string): string {
  return `rgb(${channels(accent).map((c) => Math.round(c * 0.62)).join(', ')})`;
}

/** Only shapes that plain React Native views can draw, so the SDK needs no SVG library. */
export type IllustrationShape = { opacity?: number } & (
  | { kind: 'oval'; cx: number; cy: number; rx: number; ry: number; rotate?: number; fill?: ShapeColor; stroke?: ShapeColor; strokeWidth?: number }
  | { kind: 'rect'; x: number; y: number; width: number; height: number; radius: number | [topLeft: number, topRight: number, bottomRight: number, bottomLeft: number]; rotate?: number; fill?: ShapeColor; stroke?: ShapeColor; strokeWidth?: number }
  /** Its tip is at `x`, `y`. It points up, before it's turned around its tip. */
  | { kind: 'triangle'; x: number; y: number; length: number; base: number; rotate?: number; fill: ShapeColor }
  | { kind: 'line'; points: Array<[number, number]>; color: ShapeColor; width: number }
);

export const ILLUSTRATION_WIDTH = 280;
export const ILLUSTRATION_HEIGHT = 160;

const check = (x: number, y: number, size: number, width = 4): IllustrationShape => ({
  kind: 'line',
  points: [[x - size, y], [x - size * 0.25, y + size * 0.7], [x + size, y - size * 0.7]],
  color: '#FFFFFF',
  width,
});

const dot = (cx: number, cy: number, r: number, fill: ShapeColor, opacity = 1): IllustrationShape => ({ kind: 'oval', cx, cy, rx: r, ry: r, fill, opacity });

const ring = (cx: number, cy: number, r: number, stroke: ShapeColor, strokeWidth: number, opacity = 1): IllustrationShape => ({
  kind: 'oval', cx, cy, rx: r, ry: r, stroke, strokeWidth, opacity,
});

/** A smooth line through a curve's points: start, bend, bend, end. */
function curve(p0: [number, number], p1: [number, number], p2: [number, number], p3: [number, number], steps = 28): Array<[number, number]> {
  return Array.from({ length: steps + 1 }, (_, i) => {
    const t = i / steps;
    const at = (k: 0 | 1) => (1 - t) ** 3 * p0[k] + 3 * (1 - t) ** 2 * t * p1[k] + 3 * (1 - t) * t * t * p2[k] + t ** 3 * p3[k];
    return [Math.round(at(0) * 100) / 100, Math.round(at(1) * 100) / 100];
  });
}

const growthBars = [[52, 14], [84, 22], [116, 36], [148, 54], [180, 74], [212, 92]] as const;

/** Drawn in a 280 by 160 box, back to front. */
export const ILLUSTRATION_SHAPES: Record<IllustrationName, IllustrationShape[]> = {
  focus_orbit: [
    ring(140, 80, 72, 'accent', 1.5, 0.22),
    ring(140, 80, 50, 'primary', 1.5, 0.5),
    dot(140, 80, 38, 'accent', 0.16),
    dot(140, 80, 26, 'blend'),
    dot(208, 57, 8, 'accent'),
    dot(76, 112, 5, 'primary'),
    dot(104, 45, 4, 'accent', 0.7),
    dot(176, 115, 5, 'primary', 0.7),
    check(140, 80, 10),
  ],
  growth_wave: [
    ...growthBars.map(([x, height]): IllustrationShape => ({ kind: 'rect', x, y: 136 - height, width: 20, height, radius: 6, fill: 'primary', opacity: 0.22 })),
    { kind: 'line', points: [[40, 136], [244, 136]], color: 'primary', width: 2, opacity: 0.35 },
    { kind: 'line', points: curve([44, 112], [104, 110], [138, 78], [232, 30]), color: 'accent', width: 5 },
    dot(232, 30, 16, 'accent', 0.25),
    { kind: 'oval', cx: 232, cy: 30, rx: 8, ry: 8, fill: 'accent', stroke: '#FFFFFF', strokeWidth: 2.5 },
  ],
  calm_meadow: [
    dot(196, 56, 34, 'accent', 0.18),
    dot(196, 56, 20, 'accent', 0.85),
    { kind: 'oval', cx: 78, cy: 168, rx: 128, ry: 68, fill: 'accent', opacity: 0.28 },
    { kind: 'oval', cx: 214, cy: 176, rx: 122, ry: 62, fill: 'accent', opacity: 0.45 },
    { kind: 'oval', cx: 126, cy: 194, rx: 170, ry: 60, fill: 'blend' },
    { kind: 'line', points: [[62, 44], [92, 44]], color: 'accent', width: 6, opacity: 0.35 },
    { kind: 'line', points: [[76, 56], [118, 56]], color: 'accent', width: 6, opacity: 0.25 },
  ],
  celebration_burst: [
    dot(140, 80, 58, 'accent', 0.12),
    dot(140, 80, 44, 'accent', 0.16),
    dot(140, 80, 31, 'blend'),
    check(140, 80, 12, 4.5),
    dot(62, 42, 6, '#FBBF24'),
    dot(220, 48, 7, 'accent'),
    dot(74, 122, 5, '#60A5FA'),
    dot(212, 120, 6, '#F472B6'),
    { kind: 'rect', x: 88, y: 20, width: 7, height: 14, radius: 3, rotate: -28, fill: '#F472B6' },
    { kind: 'rect', x: 190, y: 16, width: 7, height: 14, radius: 3, rotate: 32, fill: '#FBBF24' },
    { kind: 'rect', x: 40, y: 82, width: 7, height: 14, radius: 3, rotate: 62, fill: 'accent' },
    { kind: 'rect', x: 238, y: 82, width: 7, height: 14, radius: 3, rotate: -58, fill: '#60A5FA' },
  ],
  security_vault: [
    dot(140, 80, 70, 'accent', 0.12),
    { kind: 'rect', x: 112, y: 24, width: 56, height: 74, radius: 28, stroke: 'accent', strokeWidth: 9 },
    { kind: 'rect', x: 94, y: 62, width: 92, height: 72, radius: 18, fill: 'blend' },
    check(140, 98, 14, 5),
  ],
  roadmap_steps: [
    { kind: 'line', points: [[44, 122], [104, 122], [104, 84], [168, 84], [168, 46], [232, 46]], color: 'accent', width: 4, opacity: 0.55 },
    { kind: 'oval', cx: 44, cy: 122, rx: 11, ry: 11, fill: 'primary', stroke: '#FFFFFF', strokeWidth: 2.5 },
    { kind: 'oval', cx: 104, cy: 84, rx: 11, ry: 11, fill: 'primary', stroke: '#FFFFFF', strokeWidth: 2.5 },
    { kind: 'oval', cx: 168, cy: 46, rx: 11, ry: 11, fill: 'primary', stroke: '#FFFFFF', strokeWidth: 2.5 },
    dot(232, 46, 26, 'accent', 0.2),
    dot(232, 46, 17, 'blend'),
    check(232, 46, 7, 3.5),
  ],
};
