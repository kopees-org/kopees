import { useEffect, useMemo, useSyncExternalStore, type CSSProperties } from 'react';
import { fontsUsed, isPhoneFont, pickFontFile, type Flow, type FontFile, type TextStyle } from '@kopees/core';
import { FONT_STACKS } from './StickerArt';

/** The list of 2,000 fonts is only loaded when a flow uses one of them, or someone opens the font menu. */
type FontList = typeof import('@kopees/core/fonts');
let list: FontList | undefined;
let loading: Promise<unknown> | undefined;
const waiting = new Set<() => void>();

export function loadFontList(): Promise<unknown> {
  loading ??= import('@kopees/core/fonts').then(
    (loaded) => {
      list = loaded;
      waiting.forEach((tell) => tell());
    },
    () => {
      // Offline, for example. The next one who needs it tries again.
      loading = undefined;
    },
  );
  return loading;
}

const subscribe = (tell: () => void) => {
  waiting.add(tell);
  return () => void waiting.delete(tell);
};

/** The list of fonts, once it's there. */
export function useFontList(wanted: boolean): FontList | undefined {
  useEffect(() => {
    if (wanted) void loadFontList();
  }, [wanted]);
  return useSyncExternalStore(subscribe, () => list, () => list);
}

/** The files of the team's own fonts, which are among its assets (brandAssets.ts). */
let ownFonts: readonly FontFile[] = [];
export function setOwnFonts(files: readonly FontFile[]): void {
  ownFonts = files;
  for (const file of files) addFace(webName(file.family), file.url, file.weight, file.italic);
}

/** The flow with the files of the team's own fonts it uses, all weights, before those it already has. */
function withOwnFonts(flow: Flow): Flow {
  if (ownFonts.length === 0) return flow;
  const used = new Set(fontsUsed(flow).map((f) => f.family));
  const own = ownFonts.filter((f) => used.has(f.family));
  return own.length === 0 ? flow : { ...flow, fonts: [...own, ...(flow.fonts ?? []).filter((f) => !own.some((o) => o.url === f.url))].slice(0, 60) };
}

/** The flow with the files of its fonts, as far as they're known. The server fills in the rest. */
export const withFonts = (flow: Flow): Flow => {
  const ready = withOwnFonts(flow);
  return list ? list.withFontFiles(ready) : ready;
};

const SYSTEM = 'var(--font-body)';

/** A name of its own, so a flow's fonts never change how Studio itself looks. */
const webName = (family: string) => `Kopees ${family}`;

/** A font as the browser knows it, with the letters that show until it's there. */
export const cssFamily = (family: string): string => (isPhoneFont(family) ? (FONT_STACKS[family] ?? SYSTEM) : `${JSON.stringify(webName(family))}, ${SYSTEM}`);

const added = new Set<string>();

/** Tells the browser where a font is. It downloads the file when a text first needs it. */
export function addFace(name: string, url: string, weight = 400, italic = false): void {
  const key = `${name}|${weight}|${italic}|${url}`;
  if (typeof FontFace === 'undefined' || added.has(key)) return;
  added.add(key);
  try {
    document.fonts.add(new FontFace(name, `url(${JSON.stringify(url)})`, { weight: String(weight), style: italic ? 'italic' : 'normal', display: 'swap' }));
  } catch {
    // An address the browser doesn't take. The text shows in the usual letters.
  }
}

/** The files of a flow's fonts, which the browser then knows too. */
export function useFlowFonts(flow: Flow): readonly FontFile[] {
  const used = useMemo(() => fontsUsed(flow).length > 0, [flow]);
  const fonts = useFontList(used);
  const files = useMemo(() => (used ? ((fonts ? fonts.withFontFiles(flow) : flow).fonts ?? []) : []), [used, fonts, flow]);
  useEffect(() => {
    for (const file of files) addFace(webName(file.family), file.url, file.weight, file.italic);
  }, [files]);
  return files;
}

/** How a text looks with its own text style. `usual` is the font it has without one. */
export function lettersOf(files: readonly FontFile[], usual: string, weight: number, style?: TextStyle): CSSProperties {
  const family = style?.family ?? usual;
  const wanted = style?.weight ?? weight;
  const italic = style?.italic ?? false;
  return {
    fontFamily: cssFamily(family),
    // The file the phone takes too. A browser would choose another one now and then.
    fontWeight: pickFontFile(files, family, wanted, italic)?.weight ?? wanted,
    ...(italic ? { fontStyle: 'italic' } : null),
    ...(style?.decoration ? { textDecoration: style.decoration === 'underline' ? 'underline' : 'line-through' } : null),
    ...(style?.letterSpacing !== undefined ? { letterSpacing: `${style.letterSpacing / 100}em` } : null),
  };
}

/** What the list calls a font: serif, mono and so on. */
export const kindOf = (family: string): string | undefined => list?.listedFont(family)?.kind;

const WEIGHTS: Record<number, string> = {
  100: 'Thin',
  200: 'Extra light',
  300: 'Light',
  400: 'Regular',
  500: 'Medium',
  600: 'Semibold',
  700: 'Bold',
  800: 'Extra bold',
  900: 'Black',
};
export const weightName = (weight: number): string => WEIGHTS[weight] ?? String(weight);

/** The weights a font has: all of them for the phone's own letters, and for a font nobody knows. */
export function weightsOf(family: string, files: readonly FontFile[] = []): number[] {
  const all = Object.keys(WEIGHTS).map(Number);
  if (isPhoneFont(family)) return all;
  const own = [...new Set([...files, ...ownFonts].filter((f) => f.family === family).map((f) => f.weight))].sort((a, b) => a - b);
  return list?.listedFont(family)?.weights ?? (own.length > 0 ? own : all);
}

/** The weight that a font shows when it doesn't have the one asked for. */
export const nearestWeight = (weights: readonly number[], weight: number): number =>
  pickFontFile(weights.map((w) => ({ family: 'x', weight: w, italic: false, url: '' })), 'x', weight)?.weight ?? weight;
