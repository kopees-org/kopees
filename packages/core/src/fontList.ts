/**
 * The fonts people can pick in Studio and with the MCP tools. It's an entry of its own,
 * `@kopees/core/fonts`, so apps don't carry the list: a flow brings the addresses of its files.
 */
import { FONT_ROWS } from './fontRows.js';
import { fontsUsed, pickFontFile } from './fonts.js';
import type { Flow, FontFile } from './schema.js';

export const FONT_KINDS = ['sans', 'serif', 'display', 'handwriting', 'mono'] as const;
export type FontKind = (typeof FONT_KINDS)[number];

/** Where phones get listed fonts from. */
const CDN = 'https://cdn.jsdelivr.net/fontsource/fonts/';

export interface ListedFont {
  family: string;
  kind: FontKind;
  weights: number[];
  /** Whether it has real italics. */
  italic: boolean;
}

interface Entry extends ListedFont {
  id: string;
  version: string;
}

const entries = new Map<string, Entry>(
  FONT_ROWS.map(([family, kind, weights, italic, version, id]) => [
    family.toLowerCase(),
    { family, kind: FONT_KINDS[kind] ?? 'sans', weights: [...weights].map((w) => Number(w) * 100), italic: italic === 1, version, id: id ?? family.toLowerCase().replaceAll(' ', '-') },
  ]),
);

/** Every font on the list, by name. All are free to use in apps (OFL or Apache license). */
export const LISTED_FONTS: readonly ListedFont[] = [...entries.values()];

/** A font by its name, in any mix of big and small letters. */
export const listedFont = (family: string): ListedFont | undefined => entries.get(family.trim().toLowerCase());

/** The file for a weight, or for the nearest one the font has. Undefined when it isn't on the list. */
export function listedFontFile(family: string, weight: number, italic = false): FontFile | undefined {
  const font = entries.get(family.trim().toLowerCase());
  if (!font) return undefined;
  const slanted = italic && font.italic;
  const near = pickFontFile(font.weights.map((w) => ({ family: font.family, weight: w, italic: slanted, url: '' })), font.family, weight, slanted);
  if (!near) return undefined;
  return { ...near, url: `${CDN}${font.id}@${font.version}/latin-${near.weight}-${slanted ? 'italic' : 'normal'}.ttf` };
}

/**
 * The flow with the files of every font it uses, and none it doesn't. Files from elsewhere,
 * such as a brand's own, stay as they are and go before a listed font of the same name. Call it before saving or publishing.
 */
export function withFontFiles(flow: Flow): Flow {
  const used = fontsUsed(flow);
  const files = new Map<string, FontFile>();
  for (const { family, weight, italic } of used) {
    const file = pickFontFile(flow.fonts?.filter((f) => !f.url.startsWith(CDN)), family, weight, italic) ?? listedFontFile(family, weight, italic);
    if (file) files.set(file.url, { ...file, family });
  }
  const fonts = [...files.values()].sort((a, b) => (a.url < b.url ? -1 : 1)).slice(0, 60);
  if (fonts.length === 0 && !flow.fonts) return flow;
  const { fonts: before, ...rest } = flow;
  if (fonts.length === 0) return rest;
  return JSON.stringify(before) === JSON.stringify(fonts) ? flow : { ...rest, fonts };
}
