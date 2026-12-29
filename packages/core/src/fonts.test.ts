import { describe, expect, it } from 'vitest';
import { LISTED_FONTS, listedFont, listedFontFile, withFontFiles } from './fontList.js';
import { DEMO_FLOW, FlowSchema, fontsUsed, inCase, pickFontFile, resolveFlowForMode, resolveFlowTheme, LOOKALIKE_FONTS, usableFont, withFontsOf, withHeadingFont, type Flow, type FontFile } from './index.js';

const flowWith = (change: Record<string, unknown>, theme: Record<string, unknown> = {}): Flow =>
  FlowSchema.parse({
    id: 'f', placement: 'p', name: 'F', entryScreenId: 'one', theme,
    screens: [{ id: 'one', name: 'One', blocks: [{ id: 'h', type: 'heading', text: 'Hi', ...change }] }],
  });
const names = (flow: Flow) => fontsUsed(flow).map((f) => `${f.family} ${f.weight}${f.italic ? 'i' : ''}`).sort();

describe('text styles', () => {
  it('leaves flows without them as they were', () => {
    const flow = flowWith({});
    expect(flow.screens[0]!.blocks[0]).not.toHaveProperty('textStyle');
    expect(fontsUsed(flow)).toEqual([]);
    expect(withFontFiles(flow)).toBe(flow);
  });

  it('can differ between light and dark mode', () => {
    const flow = flowWith({ textStyle: { italic: true }, modes: { dark: { textStyle: null }, light: { textStyle: { case: 'upper' } } } });
    const shown = (mode: 'light' | 'dark') => (resolveFlowForMode(flow, mode).screens[0]!.blocks[0] as { textStyle?: unknown }).textStyle;
    expect(shown('light')).toEqual({ case: 'upper' });
    expect(shown('dark')).toBeUndefined();
  });

  it('keeps the fonts in a counterpart made for the other mode', () => {
    const flow = flowWith({}, { background: '#101010', font: 'serif', headingFont: 'Lora', bodyFont: 'Inter', backStyle: 'chevron' });
    for (const mode of ['light', 'dark'] as const) expect(resolveFlowTheme(flow, mode)).toMatchObject({ font: 'serif', headingFont: 'Lora', bodyFont: 'Inter', backStyle: 'chevron' });
  });

  it('changes the case for show', () => {
    expect(inCase('it’s a big Day', 'title')).toBe('It’s A Big Day');
    expect(inCase('Été', 'upper')).toBe('ÉTÉ');
    expect(inCase('Hi', undefined)).toBe('Hi');
  });
});

describe('font files', () => {
  const file = (weight: number, italic = false): FontFile => ({ family: 'A', weight, italic, url: `https://example.com/${weight}${italic}` });

  it('takes the nearest weight, and an upright file before another font', () => {
    const files = [file(400), file(700), file(300, true)];
    expect(pickFontFile(files, 'A', 800)?.weight).toBe(700);
    expect(pickFontFile(files, 'A', 550)?.weight).toBe(700);
    expect(pickFontFile(files, 'A', 700, true)).toMatchObject({ weight: 300, italic: true });
    expect(pickFontFile([file(400)], 'A', 400, true)?.italic).toBe(false);
    expect(pickFontFile(files, 'B', 400)).toBeUndefined();
  });

  it('finds what each text uses, in both modes and on the main button', () => {
    const flow = flowWith({ textStyle: { family: 'Lora', weight: 500 }, modes: { dark: { textStyle: { family: 'Inter', italic: true } } } }, { bodyFont: 'Poppins' });
    flow.screens[0]!.ctaStyle = { ...DEMO_FLOW.screens[0]!.ctaStyle!, textStyle: { family: 'Oswald' } };
    expect(names(flow)).toEqual(['Inter 700i', 'Lora 500', 'Oswald 700', 'Poppins 400', 'Poppins 600']);
  });

  it('adds listed files, keeps a brand’s own and drops what isn’t used', () => {
    const own = { family: 'Acme', weight: 700, italic: false, url: 'https://example.com/acme.ttf' };
    const flow = { ...flowWith({ textStyle: { family: 'Playfair Display', weight: 900, italic: true } }, { headingFont: 'Acme' }), fonts: [own, { ...own, family: 'Gone', url: 'https://example.com/gone.ttf' }] };
    const saved = withFontFiles(flow);
    // There's a listed font called Acme too: the brand's own wins.
    expect(saved.fonts).toEqual([
      expect.objectContaining({ family: 'Playfair Display', weight: 900, italic: true, url: expect.stringMatching(/^https:\/\/cdn\.jsdelivr\.net\/fontsource\/fonts\/playfair-display@[\d.]+\/latin-900-italic\.ttf$/) }),
      own,
    ]);
    expect(withFontFiles(saved)).toBe(saved);
    expect(FlowSchema.safeParse(saved).success).toBe(true);
    expect(withFontFiles({ ...flowWith({}), fonts: [own] })).not.toHaveProperty('fonts');
  });

  it('knows its fonts by name and what they have', () => {
    expect(LISTED_FONTS.length).toBeGreaterThan(1500);
    expect(listedFont(' playfair display ')?.family).toBe('Playfair Display');
    expect(listedFontFile('Bebas Neue', 800, true)).toMatchObject({ weight: 400, italic: false });
    expect(listedFontFile('No Such Font', 400)).toBeUndefined();
    for (const font of LISTED_FONTS) expect(font.weights.length, font.family).toBeGreaterThan(0);
  });

  it('changes the fonts of all themes at once, and leaves older apps the letters most like them', () => {
    const themed = { ...DEMO_FLOW, themes: { light: { ...DEMO_FLOW.theme, primary: '#111111', font: 'mono' as const }, dark: DEMO_FLOW.theme } };
    const next = withFontsOf(themed, { ...withHeadingFont(DEMO_FLOW.theme, 'Playfair Display', 'serif'), bodyFont: 'Inter' });
    for (const theme of [next.theme, next.themes?.light, next.themes?.dark]) expect(theme).toMatchObject({ font: 'serif', headingFont: 'Playfair Display', bodyFont: 'Inter' });
    expect(next.themes?.light?.primary).toBe('#111111');
    expect(withHeadingFont(next.theme, 'system')).not.toHaveProperty('headingFont');
    expect(withHeadingFont(next.theme, 'Bebas Neue', 'display')).not.toHaveProperty('font');
  });

  it('knows a usable font for names people know', () => {
    for (const family of Object.values(LOOKALIKE_FONTS)) expect(listedFont(family)?.family).toBe(family);
    expect(['Times New Roman', 'helvetica', ' SF Pro ', 'Lora'].map(usableFont)).toEqual(['Tinos', 'Arimo', 'system', 'Lora']);
  });
});
