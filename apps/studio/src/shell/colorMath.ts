/**
 * Color math (HSVA <-> RGBA <-> HEX) and browser-persisted saved color styles for
 * Studio UX v2 Color Picker v2 (DESIGN.md -> Popovers and pages -> Color picker).
 */

export interface Hsva {
  /** Hue 0..360 */
  h: number;
  /** Saturation 0..100 */
  s: number;
  /** Value/brightness 0..100 */
  v: number;
  /** Alpha 0..100 */
  a: number;
}

export interface Rgba {
  r: number;
  g: number;
  b: number;
  /** Alpha 0..100 */
  a: number;
}

export interface SavedColorStyle {
  id: string;
  name: string;
  color: string;
}

const SAVED_STYLES_STORAGE = 'kopees.colorStyles.v1';
const MAX_SAVED_STYLES = 40;

function clamp(n: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, n));
}

function toHexByte(n: number): string {
  return clamp(Math.round(n), 0, 255).toString(16).padStart(2, '0').toUpperCase();
}

/** Normalizes #RGB, #RRGGBB, or #RRGGBBAA (with or without leading #) into uppercase #RRGGBB or #RRGGBBAA. */
export function normalizeHexInput(raw: string): string | null {
  const cleaned = raw.trim().replace(/^#/, '');
  if (/^[0-9a-fA-F]{3}$/.test(cleaned)) {
    const expanded = cleaned
      .split('')
      .map((c) => c + c)
      .join('')
      .toUpperCase();
    return `#${expanded}`;
  }
  if (/^[0-9a-fA-F]{6}$/.test(cleaned)) {
    return `#${cleaned.toUpperCase()}`;
  }
  if (/^[0-9a-fA-F]{8}$/.test(cleaned)) {
    const upper = cleaned.toUpperCase();
    return upper.endsWith('FF') ? `#${upper.slice(0, 6)}` : `#${upper}`;
  }
  return null;
}

export function hexToRgba(hex: string): Rgba | null {
  const norm = normalizeHexInput(hex);
  if (!norm) return null;
  const body = norm.slice(1);
  const r = parseInt(body.slice(0, 2), 16);
  const g = parseInt(body.slice(2, 4), 16);
  const b = parseInt(body.slice(4, 6), 16);
  const a = body.length === 8 ? Math.round((parseInt(body.slice(6, 8), 16) / 255) * 100) : 100;
  return { r, g, b, a };
}

export function rgbToHsv(r: number, g: number, b: number): { h: number; s: number; v: number } {
  const rn = clamp(r, 0, 255) / 255;
  const gn = clamp(g, 0, 255) / 255;
  const bn = clamp(b, 0, 255) / 255;
  const max = Math.max(rn, gn, bn);
  const min = Math.min(rn, gn, bn);
  const d = max - min;

  let h = 0;
  if (d !== 0) {
    if (max === rn) h = ((gn - bn) / d) % 6;
    else if (max === gn) h = (bn - rn) / d + 2;
    else h = (rn - gn) / d + 4;
    h = h * 60;
    if (h < 0) h += 360;
  }
  const s = max === 0 ? 0 : (d / max) * 100;
  const v = max * 100;
  return { h, s, v };
}

export function hsvToRgb(h: number, s: number, v: number): { r: number; g: number; b: number } {
  const hn = ((h % 360) + 360) % 360;
  const sn = clamp(s, 0, 100) / 100;
  const vn = clamp(v, 0, 100) / 100;
  const c = vn * sn;
  const x = c * (1 - Math.abs(((hn / 60) % 2) - 1));
  const m = vn - c;

  let rp = 0;
  let gp = 0;
  let bp = 0;
  if (hn < 60) [rp, gp, bp] = [c, x, 0];
  else if (hn < 120) [rp, gp, bp] = [x, c, 0];
  else if (hn < 180) [rp, gp, bp] = [0, c, x];
  else if (hn < 240) [rp, gp, bp] = [0, x, c];
  else if (hn < 300) [rp, gp, bp] = [x, 0, c];
  else [rp, gp, bp] = [c, 0, x];

  return {
    r: Math.round((rp + m) * 255),
    g: Math.round((gp + m) * 255),
    b: Math.round((bp + m) * 255),
  };
}

export function parseHexColor(hex: string): Hsva {
  const rgba = hexToRgba(hex) ?? { r: 0, g: 153, b: 255, a: 100 };
  const hsv = rgbToHsv(rgba.r, rgba.g, rgba.b);
  return { ...hsv, a: rgba.a };
}

/** Formats HSVA as #RRGGBB (when opaque or includeAlpha=false) or #RRGGBBAA (when translucent). */
export function formatHexColor(hsva: Hsva, opts?: { includeAlpha?: boolean }): string {
  const { r, g, b } = hsvToRgb(hsva.h, hsva.s, hsva.v);
  const base = `#${toHexByte(r)}${toHexByte(g)}${toHexByte(b)}`;
  const alpha = clamp(Math.round(hsva.a), 0, 100);
  if (opts?.includeAlpha === false || alpha >= 100) return base;
  return `${base}${toHexByte((alpha / 100) * 255)}`;
}

/** Splits any hex color into its 6-digit opaque hex and 0..100 alpha percentage. */
export function splitHexAlpha(hex: string): { rgbHex: string; alpha: number } {
  const norm = normalizeHexInput(hex) ?? '#0099FF';
  if (norm.length === 9) {
    const alpha = Math.round((parseInt(norm.slice(7, 9), 16) / 255) * 100);
    return { rgbHex: norm.slice(0, 7), alpha };
  }
  return { rgbHex: norm, alpha: 100 };
}

/** Combines a 6-digit hex and 0..100 alpha percentage into #RRGGBB or #RRGGBBAA. */
export function combineHexAlpha(rgbHex: string, alpha: number): string {
  const base = (normalizeHexInput(rgbHex) ?? '#0099FF').slice(0, 7);
  const clamped = clamp(Math.round(alpha), 0, 100);
  if (clamped >= 100) return base;
  return `${base}${toHexByte((clamped / 100) * 255)}`;
}

export function hsvToCss(hsva: Hsva): string {
  const { r, g, b } = hsvToRgb(hsva.h, hsva.s, hsva.v);
  const a = clamp(hsva.a, 0, 100) / 100;
  return `rgba(${r}, ${g}, ${b}, ${a})`;
}

// ── Saved color styles (persisted per browser) ───────────────────────────────

function readStorage(): Storage | null {
  try {
    return typeof localStorage === 'undefined' ? null : localStorage;
  } catch {
    return null;
  }
}

export function loadSavedColorStyles(): SavedColorStyle[] {
  try {
    const raw = readStorage()?.getItem(SAVED_STYLES_STORAGE);
    if (!raw) return [];
    const parsed = JSON.parse(raw) as unknown;
    if (!Array.isArray(parsed)) return [];
    return parsed
      .filter(
        (item): item is SavedColorStyle =>
          Boolean(item) &&
          typeof item === 'object' &&
          typeof (item as SavedColorStyle).id === 'string' &&
          typeof (item as SavedColorStyle).name === 'string' &&
          typeof (item as SavedColorStyle).color === 'string' &&
          normalizeHexInput((item as SavedColorStyle).color) !== null,
      )
      .slice(0, MAX_SAVED_STYLES);
  } catch {
    return [];
  }
}

export function saveSavedColorStyles(styles: SavedColorStyle[]): void {
  try {
    readStorage()?.setItem(SAVED_STYLES_STORAGE, JSON.stringify(styles.slice(0, MAX_SAVED_STYLES)));
  } catch {
    // Storage full or unavailable
  }
}

export function createSavedColorStyle(name: string, color: string): SavedColorStyle | null {
  const norm = normalizeHexInput(color);
  const trimmed = name.trim().slice(0, 48);
  if (!norm || !trimmed) return null;
  return {
    id: `cs_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 5)}`,
    name: trimmed,
    color: norm,
  };
}
