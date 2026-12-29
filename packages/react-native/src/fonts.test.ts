import { beforeEach, describe, expect, it, vi } from 'vitest';
import { DEMO_FLOW, type FontFile } from '@kopees/core';

vi.mock('react-native', () => ({ Platform: { OS: 'ios' }, StyleSheet: { flatten: (s: unknown) => s }, Text: () => null }));

const file = (weight: number, italic = false, family = 'Lora'): FontFile => ({ family, weight, italic, url: `https://example.com/${family}-${weight}${italic}.ttf` });
const flow = { ...DEMO_FLOW, fonts: [file(400), file(700)] };

let fonts: typeof import('./fonts.js');
beforeEach(async () => {
  vi.resetModules();
  fonts = await import('./fonts.js');
});

describe('loadFonts', () => {
  it('loads every file once, under a name of its own', async () => {
    const loadFont = vi.fn(async () => {});
    const seen: number[] = [];
    await fonts.loadFonts(flow, loadFont, 100, (files) => seen.push(files.length));
    await fonts.loadFonts(flow, loadFont, 100, (files) => seen.push(files.length));
    expect(loadFont).toHaveBeenCalledTimes(2);
    expect(loadFont).toHaveBeenCalledWith(fonts.fontName(flow.fonts[0]!.url), flow.fonts[0]!.url);
    expect(seen).toEqual([2, 2]);
  });

  it('doesn’t hold up the flow for a slow file, and shows it when it arrives', async () => {
    let arrive = () => {};
    const loadFont = (_name: string, url: string) => (url.includes('700') ? new Promise<void>((done) => (arrive = done)) : Promise.resolve());
    const seen: number[] = [];
    await fonts.loadFonts(flow, loadFont, 20, (files) => seen.push(files.length));
    expect(seen).toEqual([1]);
    arrive();
    await vi.waitFor(() => expect(seen).toEqual([1, 2]));
  });

  it('survives an app that fails, and tries again next time', async () => {
    const seen = vi.fn();
    const loadFont = vi.fn(() => {
      throw new Error('no');
    });
    await fonts.loadFonts(flow, loadFont, 100, seen);
    await fonts.loadFonts(flow, loadFont, 100, seen);
    expect(seen).not.toHaveBeenCalled();
    expect(loadFont).toHaveBeenCalledTimes(4);
    await fonts.loadFonts(flow, undefined, 100, seen);
  });
});

describe('lettersOf', () => {
  it('uses a loaded file without thickening it again', () => {
    expect(fonts.lettersOf(flow.fonts, 'Lora', { fontWeight: '800', fontSize: 20 }, { letterSpacing: 5, decoration: 'line_through' })).toEqual({
      fontFamily: fonts.fontName(flow.fonts[1]!.url), fontWeight: 'normal', fontStyle: 'normal', letterSpacing: 1, textDecorationLine: 'line-through',
    });
  });

  it('falls back to the phone’s letters in the same weight', () => {
    expect(fonts.lettersOf([], 'Lora', { fontWeight: '700' }, { weight: 900, italic: true })).toEqual({ fontWeight: '900', fontStyle: 'italic' });
    expect(fonts.lettersOf([], 'serif', { fontWeight: '700' })).toEqual({ fontFamily: 'ui-serif' });
    expect(fonts.lettersOf([], 'system', { fontWeight: '700' })).toEqual({});
  });
});
