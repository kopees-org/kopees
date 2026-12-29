import { FontStyleSchema, type Block, type Flow, type FontFile, type FontStyle, type TextStyle, type Theme } from './schema.js';

/** True for the letters that come with the phone, which need no file. */
export const isPhoneFont = (family: string): family is FontStyle => (FontStyleSchema.options as readonly string[]).includes(family);

/** The font of headings, buttons and big numbers. */
export const headingFont = (theme: Theme): string => theme.headingFont ?? theme.font ?? 'system';
/** The font of everything else. */
export const bodyFont = (theme: Theme): string => theme.bodyFont ?? 'system';

/**
 * The file that comes closest to the letters asked for, or undefined when the flow has none of this
 * font. An italic text takes an upright file rather than another font. Between two weights equally
 * far away, text of 500 and up takes the heavier one.
 */
export function pickFontFile(files: readonly FontFile[] | undefined, family: string, weight: number, italic = false): FontFile | undefined {
  let best: FontFile | undefined;
  let bestScore = Infinity;
  for (const file of files ?? []) {
    if (file.family !== family) continue;
    const heavier = file.weight > weight;
    const score = (file.italic === italic ? 0 : 10_000) + Math.abs(file.weight - weight) * 2 + (heavier === weight >= 500 ? 0 : 1);
    if (score < bestScore) {
      best = file;
      bestScore = score;
    }
  }
  return best;
}

/** A text as it shows with a `case`. `title` makes the first letter of every word big and leaves the rest. */
export function inCase(text: string, letters: TextStyle['case']): string {
  if (letters === 'upper') return text.toUpperCase();
  if (letters === 'lower') return text.toLowerCase();
  if (letters === 'title') return text.replace(/(^|\s)(\S)/gu, (_all, space: string, first: string) => space + first.toUpperCase());
  return text;
}

export interface UsedFont {
  family: string;
  weight: number;
  italic: boolean;
}

/** Weights that text without a weight of its own has: buttons and titles, then answers and small print. */
const HEADING_WEIGHTS = [700];
const BODY_WEIGHTS = [400, 600];
const BUTTON_WEIGHT = 700;
const BADGE_WEIGHT = 700;

/** Every font a flow shows in light or dark mode, each once. Without the letters that come with the phone. */
export function fontsUsed(flow: Flow): UsedFont[] {
  const found = new Map<string, UsedFont>();
  const add = (family: string | undefined, weight: number, italic = false) => {
    if (family && !isPhoneFont(family)) found.set(`${family}|${weight}|${italic}`, { family, weight, italic });
  };
  const themes = [flow.theme, flow.themes?.light, flow.themes?.dark].filter((t): t is Theme => t !== undefined);
  const headings = new Set(themes.map(headingFont));
  const bodies = new Set(themes.map(bodyFont));
  for (const family of headings) for (const weight of HEADING_WEIGHTS) add(family, weight);
  for (const family of bodies) for (const weight of BODY_WEIGHTS) add(family, weight);

  const text = (style: TextStyle | undefined | null, weight: number, usual: Set<string>) => {
    for (const family of style?.family ? [style.family] : usual) add(family, style?.weight ?? weight, style?.italic ?? false);
  };
  /** A mode can change the font, the weight or both. */
  const block = (b: Block) => {
    if (b.type !== 'heading' && b.type !== 'subtext' && b.type !== 'badge' && b.type !== 'button') return;
    const usual = b.type === 'heading' || b.type === 'button' ? headings : bodies;
    const own = 'fontWeight' in b ? Number(b.fontWeight) : b.type === 'button' ? BUTTON_WEIGHT : BADGE_WEIGHT;
    text(b.textStyle, own, usual);
    for (const change of [b.modes?.light, b.modes?.dark]) {
      if (!change) continue;
      const weight = 'fontWeight' in change && change.fontWeight ? Number(change.fontWeight) : own;
      text(change.textStyle === undefined ? b.textStyle : change.textStyle, weight, usual);
    }
  };
  for (const screen of flow.screens) {
    screen.blocks.forEach(block);
    for (const style of [screen.ctaStyle, screen.modes?.light?.ctaStyle, screen.modes?.dark?.ctaStyle]) {
      if (style?.textStyle) text(style.textStyle, BUTTON_WEIGHT, headings);
    }
  }
  return [...found.values()];
}
