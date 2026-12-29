import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { beforeAll, describe, expect, it } from 'vitest';
import { DEMO_FLOW, withHeadingFont, type Block, type Flow, type TextStyle } from '@kopees/core';
import { getDevicePreset } from './devices';
import { lettersOf, loadFontList, nearestWeight, weightsOf, withFonts } from './flowFonts';
import { FontMenu } from './FontPicker';
import { PhonePreview } from './PhonePreview';
import { TextStyleFields } from './TextStyleFields';

beforeAll(() => loadFontList());

const noop = () => undefined;
const first = DEMO_FLOW.screens[0]!;
const styled = (textStyle: TextStyle, theme = DEMO_FLOW.theme): Flow => ({
  ...DEMO_FLOW,
  theme,
  themes: undefined,
  screens: [{ ...first, blocks: first.blocks.map((b): Block => (b.type === 'heading' ? { ...b, textStyle } : b)) }, ...DEMO_FLOW.screens.slice(1)],
});
const preview = (flow: Flow) =>
  renderToStaticMarkup(<PhonePreview flow={flow} device={getDevicePreset('iphone-16')} scale={1} selectedScreenId={first.id} interactive={false} resetSignal={0} />);

describe('fonts in the preview', () => {
  it('shows a text in its own style and leaves the others', () => {
    const html = preview(styled({ family: 'Bebas Neue', italic: true, decoration: 'underline', letterSpacing: 4, case: 'upper' }));
    const heading = /<h2[^>]*>/.exec(html)![0];
    // The font only has one weight, so that's the one that shows.
    for (const css of ['Kopees Bebas Neue', 'font-weight:400', 'font-style:italic', 'text-decoration:underline', 'letter-spacing:0.04em']) expect(heading).toContain(css);
    expect(html).toMatch(/<h2[^>]*>[^a-z]+<\/h2>/);
    expect(html.match(/Kopees Bebas Neue/g)).toHaveLength(1);
  });

  it('gives headings and buttons one font and other text another', () => {
    const html = preview(styled({}, { ...withHeadingFont(DEMO_FLOW.theme, 'Playfair Display', 'serif'), bodyFont: 'DM Sans' }));
    expect(/<h2[^>]*>/.exec(html)![0]).toContain('Kopees Playfair Display');
    expect(/<p class="blk-atomic-subtext"[^>]*>/.exec(html)![0]).toContain('Kopees DM Sans');
  });

  it('keeps the files with the flow', () => {
    expect(withFonts(styled({ family: 'Lora' })).fonts?.map((f) => f.family)).toEqual(['Lora']);
    expect(withFonts(DEMO_FLOW)).toBe(DEMO_FLOW);
    expect(lettersOf([], 'system', 700)).toEqual({ fontFamily: 'var(--font-body)', fontWeight: 700 });
  });
});

describe('font controls', () => {
  it('only offers weights that the font has', () => {
    const html = renderToStaticMarkup(<TextStyleFields value={{ family: 'Playfair Display' }} weight={700} usual="system" files={undefined} inFlow={[]} onChange={noop} />);
    expect(html).toContain('Black');
    expect(html).not.toContain('Thin');
    expect(weightsOf('Bebas Neue')).toEqual([400]);
    expect(nearestWeight([400, 700], 600)).toBe(700);
  });

  it('lists the theme, the flow’s fonts and the phone’s before all others', () => {
    const html = renderToStaticMarkup(<FontMenu label="Font" value={undefined} usual="Lora" inFlow={['Lora']} onPick={noop} />);
    const at = ['Theme font (Lora)', 'In this flow', 'Phone fonts', '>SF Pro<', '>SF Mono<', '>Times New Roman<'].map((words) => html.indexOf(words));
    expect(at.every((place, i) => place > (at[i - 1] ?? -1))).toBe(true);
    // Only the rows in view are drawn, not all 2,000.
    expect(html.match(/role="option"/g)!.length).toBeLessThan(30);
  });
});
