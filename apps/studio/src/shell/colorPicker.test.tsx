import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { afterEach, describe, expect, it } from 'vitest';
import { DEMO_FLOW, FlowSchema, resolveFlowTheme } from '@kopees/core';
import { AssetsPanel } from './AssetsPanel';
import { ColorPickerPanel, ColorPickerTrigger, FillPickerTrigger } from './ColorPicker';
import {
  combineHexAlpha,
  createSavedColorStyle,
  formatHexColor,
  hexToRgba,
  hsvToRgb,
  loadSavedColorStyles,
  normalizeHexInput,
  parseHexColor,
  rgbToHsv,
  saveSavedColorStyles,
  splitHexAlpha,
} from './colorMath';
import { collectColorAssets } from './flowAssets';
import { collectSelectionColors, replaceSelectionColor } from './selectionColors';

describe('colorMath', () => {
  it('normalizes 3, 6, and 8 digit hex codes and rejects invalid input', () => {
    expect(normalizeHexInput('#09f')).toBe('#0099FF');
    expect(normalizeHexInput('0099ff')).toBe('#0099FF');
    expect(normalizeHexInput('#0099ffff')).toBe('#0099FF');
    expect(normalizeHexInput('#0099ff80')).toBe('#0099FF80');
    expect(normalizeHexInput('not-a-hex')).toBeNull();
    expect(normalizeHexInput('#12345')).toBeNull();
  });

  it('round-trips HSVA <-> RGBA <-> HEX accurately including alpha', () => {
    for (const hex of ['#0099FF', '#2E7D4F', '#FFFFFF', '#000000', '#FF5577']) {
      const parsed = parseHexColor(hex);
      expect(formatHexColor(parsed)).toBe(hex);
    }
    const translucent = parseHexColor('#0099FF80');
    expect(translucent.a).toBe(50);
    expect(formatHexColor(translucent)).toBe('#0099FF80');
    expect(formatHexColor(translucent, { includeAlpha: false })).toBe('#0099FF');
    expect(splitHexAlpha('#0099FF80')).toEqual({ rgbHex: '#0099FF', alpha: 50 });
    expect(combineHexAlpha('#0099FF', 100)).toBe('#0099FF');
    expect(combineHexAlpha('#0099FF', 50)).toBe('#0099FF80');
    expect(hexToRgba('#FF0000')).toEqual({ r: 255, g: 0, b: 0, a: 100 });
    expect(hsvToRgb(0, 100, 100)).toEqual({ r: 255, g: 0, b: 0 });
    expect(rgbToHsv(0, 255, 0)).toEqual({ h: 120, s: 100, v: 100 });
  });

  it('validates and persists saved color styles', () => {
    const created = createSavedColorStyle('  Brand Blue  ', '#09f');
    expect(created).toMatchObject({ name: 'Brand Blue', color: '#0099FF' });
    expect(createSavedColorStyle('   ', '#0099FF')).toBeNull();
    expect(createSavedColorStyle('Bad', 'xyz')).toBeNull();

    const store = new Map<string, string>();
    const prev = globalThis.localStorage;
    Object.defineProperty(globalThis, 'localStorage', {
      configurable: true,
      value: {
        getItem: (k: string) => store.get(k) ?? null,
        setItem: (k: string, v: string) => store.set(k, v),
        removeItem: (k: string) => store.delete(k),
      },
    });
    try {
      saveSavedColorStyles([created!]);
      expect(loadSavedColorStyles()).toEqual([created!]);
    } finally {
      Object.defineProperty(globalThis, 'localStorage', { configurable: true, value: prev });
    }
  });
});

describe('selectionColors', () => {
  const theme = resolveFlowTheme(DEMO_FLOW, 'dark');
  const welcome = DEMO_FLOW.screens[0]!;

  it('collects effective colors for frame, block, and CTA selections', () => {
    const frameColors = collectSelectionColors(welcome, { kind: 'frame' }, theme);
    expect(frameColors.length).toBeGreaterThanOrEqual(3);
    expect(frameColors.some((g) => g.color === theme.primary.toUpperCase())).toBe(true);
    expect(frameColors.some((g) => g.color === theme.textPrimary.toUpperCase())).toBe(true);

    const ctaColors = collectSelectionColors(welcome, { kind: 'cta' }, theme);
    expect(ctaColors.map((g) => g.color)).toEqual([theme.primary.toUpperCase(), theme.primaryText.toUpperCase()]);

    const badgeColors = collectSelectionColors(welcome, { kind: 'block', blockId: 'welcome_badge' }, theme);
    expect(badgeColors.map((g) => g.color)).toEqual([theme.accent.toUpperCase(), theme.surface.toUpperCase()]);
  });

  it('replaces a selection color across matching blocks and CTA while keeping FlowSchema valid', () => {
    const updatedScreen = replaceSelectionColor(
      welcome,
      { kind: 'frame' },
      theme,
      theme.primary,
      '#0099FF',
    );
    expect(updatedScreen.ctaStyle?.backgroundColor).toBe('#0099FF');

    const updatedBadgeScreen = replaceSelectionColor(
      welcome,
      { kind: 'block', blockId: 'welcome_badge' },
      theme,
      theme.accent,
      '#FF6B35',
    );
    const badge = updatedBadgeScreen.blocks.find((b) => b.id === 'welcome_badge');
    expect(badge && badge.type === 'badge' && badge.textColor).toBe('#FF6B35');

    const candidate = {
      ...DEMO_FLOW,
      screens: DEMO_FLOW.screens.map((s, i) => (i === 0 ? updatedScreen : s)),
    };
    expect(FlowSchema.safeParse(candidate).success).toBe(true);
  });
});

describe('ColorPicker v2 components', () => {
  afterEach(() => {});

  const theme = resolveFlowTheme(DEMO_FLOW, 'dark');
  const flowColors = collectColorAssets(theme);
  const savedStyles = [{ id: 'cs_1', name: 'Ocean Blue', color: '#0099FF' }];

  it('renders Solid/Linear/Radial tabs, saturation square, hue/alpha sliders, HEX, eyedropper, and styles', () => {
    const html = renderToStaticMarkup(
      <ColorPickerPanel
        value="#0099FF"
        onChange={() => {}}
        fill={{ kind: 'solid', color: '#0099FF' }}
        onFillChange={() => {}}
        flowColors={flowColors}
        savedStyles={savedStyles}
        onSaveStyle={() => {}}
        onDeleteStyle={() => {}}
      />,
    );
    expect(html).toContain('role="dialog"');
    expect(html).toContain('>Solid<');
    expect(html).toContain('>Linear<');
    expect(html).toContain('>Radial<');
    expect(html).toContain('Color saturation and brightness');
    expect(html).toContain('aria-label="Hue"');
    expect(html).toContain('aria-label="Opacity percentage"');
    expect(html).toContain('aria-label="Hex color code"');
    expect(html).toContain('aria-label="Pick color from screen"');
    expect(html).toContain('New color style');
    expect(html).toContain('Ocean Blue');
  });

  it('renders gradient stop pills and angle input in Linear mode', () => {
    const html = renderToStaticMarkup(
      <ColorPickerPanel
        value="#1F2924"
        onChange={() => {}}
        fill={{
          kind: 'linear',
          angle: 165,
          stops: [
            { id: 's1', color: '#1F2924', position: 0, opacity: 100 },
            { id: 's2', color: '#171918', position: 100, opacity: 100 },
          ],
        }}
        onFillChange={() => {}}
        flowColors={flowColors}
        savedStyles={[]}
      />,
    );
    expect(html).toContain('Gradient stops');
    expect(html).toContain('Gradient angle degrees');
    expect(html).toContain('165');
  });

  it('renders accessible swatch triggers and saved styles in AssetsPanel', () => {
    const triggerHtml = renderToStaticMarkup(
      <ColorPickerTrigger
        value="#0099FF80"
        onChange={() => {}}
        flowColors={flowColors}
        savedStyles={savedStyles}
      />,
    );
    expect(triggerHtml).toContain('#0099FF');
    expect(triggerHtml).toContain('50%');

    const fillHtml = renderToStaticMarkup(
      <FillPickerTrigger
        fill={theme.backgroundFill!}
        onFillChange={() => {}}
        flowColors={flowColors}
        savedStyles={savedStyles}
      />,
    );
    expect(fillHtml).toContain('Linear');

    const assetsHtml = renderToStaticMarkup(
      <AssetsPanel
        flow={DEMO_FLOW}
        colorMode="dark"
        query=""
        onSelectMedia={() => {}}
        onCopyColor={() => {}}
        savedStyles={savedStyles}
        onDeleteStyle={() => {}}
        onAddBrandAsset={() => {}}
        onOpeningSound={() => {}} onUseFont={() => {}} onBrandBackground={() => {}}
      />,
    );
    expect(assetsHtml).toContain('Saved styles');
    expect(assetsHtml).toContain('Ocean Blue');
  });
});
