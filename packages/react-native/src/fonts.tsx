import React, { createContext, useContext } from 'react';
import { Platform, StyleSheet, Text as PlainText, type StyleProp, type TextProps, type TextStyle } from 'react-native';
import { isPhoneFont, pickFontFile, type Flow, type FontFile, type FontStyle, type TextStyle as FlowTextStyle } from '@kopees/core';

const IOS: Record<FontStyle, TextStyle> = {
  system: {},
  rounded: { fontFamily: 'ui-rounded' },
  serif: { fontFamily: 'ui-serif' },
  condensed: { fontFamily: 'Avenir Next Condensed' },
  mono: { fontFamily: 'ui-monospace' },
};

const ANDROID: Record<FontStyle, TextStyle> = {
  system: {},
  // Android has no rounded letters of its own.
  rounded: { fontFamily: 'sans-serif-medium' },
  serif: { fontFamily: 'serif' },
  condensed: { fontFamily: 'sans-serif-condensed' },
  mono: { fontFamily: 'monospace' },
};

/** Loads a font file under a name. With Expo: `(name, url) => Font.loadAsync({ [name]: url })`. */
export type LoadFont = (name: string, url: string) => Promise<unknown>;

/** The name a file is loaded under. Made from its address, so a new file never hides behind an old name. */
export function fontName(url: string): string {
  let hash = 0x811c9dc5;
  for (let i = 0; i < url.length; i++) hash = Math.imul(hash ^ url.charCodeAt(i), 0x01000193);
  return `kopees_${(hash >>> 0).toString(16)}`;
}

/** Files that are loaded or on their way. Fonts stay loaded until the app closes. */
const loads = new Map<string, Promise<boolean>>();

function load(file: FontFile, loadFont: LoadFont): Promise<boolean> {
  const name = fontName(file.url);
  let running = loads.get(name);
  if (!running) {
    running = (async () => {
      try {
        await loadFont(name, file.url);
        return true;
      } catch {
        return false;
      }
    })();
    loads.set(name, running);
    // Another try the next time a flow needs it.
    void running.then((loaded) => !loaded && loads.delete(name));
  }
  return running;
}

/**
 * Loads a flow's fonts. Resolves when all are done or after `waitMs`, whichever comes first, so the
 * first screen can start with its own letters. `onLoaded` gets the files that are ready, then and
 * whenever more arrive. Never rejects.
 */
export async function loadFonts(flow: Flow, loadFont: LoadFont | undefined, waitMs: number, onLoaded: (files: FontFile[]) => void): Promise<void> {
  if (!loadFont || !flow.fonts?.length) return;
  const ready: FontFile[] = [];
  let waiting = true;
  const all = Promise.all(
    flow.fonts.map(async (file) => {
      if (!(await load(file, loadFont))) return;
      ready.push(file);
      if (!waiting) onLoaded([...ready]);
    }),
  );
  let timer: ReturnType<typeof setTimeout> | undefined;
  await Promise.race([all, new Promise((done) => (timer = setTimeout(done, Math.max(0, waitMs))))]);
  clearTimeout(timer);
  waiting = false;
  if (ready.length > 0) onLoaded([...ready]);
}

/** The font of ordinary text, and the files that are loaded. */
export const FontContext = createContext<{ body: string; files: readonly FontFile[] }>({ body: 'system', files: [] });

/** The style that gives a text its letters. Without a loaded file, it's the phone's own font in the same weight. */
export function lettersOf(files: readonly FontFile[], family: string, own: TextStyle, look?: FlowTextStyle): TextStyle {
  const weight = look?.weight ?? (Number(own.fontWeight === 'bold' ? 700 : own.fontWeight) || 400);
  const italic = look?.italic ?? false;
  const file = isPhoneFont(family) ? undefined : pickFontFile(files, family, weight, italic);
  return {
    ...(file
      ? // Each file is a font of its own. A weight here would make the phone thicken it once more.
        { fontFamily: fontName(file.url), fontWeight: 'normal', fontStyle: italic && !file.italic ? 'italic' : 'normal' }
      : {
          ...(Platform.OS === 'ios' ? IOS : ANDROID)[isPhoneFont(family) ? family : 'system'],
          ...(look?.weight && { fontWeight: String(look.weight) as TextStyle['fontWeight'] }),
          ...(italic && { fontStyle: 'italic' }),
        }),
    ...(look?.letterSpacing !== undefined && { letterSpacing: ((own.fontSize ?? 14) * look.letterSpacing) / 100 }),
    ...(look?.decoration && { textDecorationLine: look.decoration === 'underline' ? 'underline' : 'line-through' }),
  };
}

/** `font` is the font of this text when it isn't ordinary text, and `look` what the flow changes about it. */
export function useLetters(style: StyleProp<TextStyle>, font?: string, look?: FlowTextStyle): TextStyle {
  const { body, files } = useContext(FontContext);
  return lettersOf(files, look?.family ?? font ?? body, StyleSheet.flatten(style) ?? {}, look);
}

/**
 * A text in the flow's fonts. Phones cut off what's outside a text's own width, and some letters reach
 * past it. `hug` is for a short text that's only as wide as its letters, as on a button: it gets a hard
 * space on both sides, which the margins take off again.
 */
export function Text({ font, look, hug, style, children, ...rest }: TextProps & { font?: string; look?: FlowTextStyle; hug?: boolean }) {
  const letters = useLetters(style, font, look);
  const isRoomy = hug && (letters.fontFamily?.startsWith('kopees_') || letters.fontStyle === 'italic');
  const size = StyleSheet.flatten(style)?.fontSize ?? 14;
  return (
    <PlainText {...rest} style={[style, letters, isRoomy && { marginHorizontal: -size / 4 }]}>
      {isRoomy ? <>{'\u00A0'}{children}{'\u00A0'}</> : children}
    </PlainText>
  );
}
