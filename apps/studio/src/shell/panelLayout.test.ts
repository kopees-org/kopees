import { afterEach, describe, expect, it, vi } from 'vitest';
import { DEMO_FLOW, type Flow } from '@kopees/core';
import { clampPanelWidth, loadLeftTab, loadPanelWidth, matchesQuery, PANEL_LIMITS, savePanelWidth } from './panelLayout';
import { collectColorAssets, collectMediaAssets } from './flowAssets';

function memoryStorage(): Storage {
  const data = new Map<string, string>();
  return {
    get length() {
      return data.size;
    },
    clear: () => data.clear(),
    getItem: (k) => data.get(k) ?? null,
    key: (i) => [...data.keys()][i] ?? null,
    removeItem: (k) => void data.delete(k),
    setItem: (k, v) => void data.set(k, String(v)),
  };
}

afterEach(() => vi.unstubAllGlobals());

describe('panel widths', () => {
  it('clamps to the limits and falls back on junk', () => {
    expect(clampPanelWidth('left', 10)).toBe(PANEL_LIMITS.left.min);
    expect(clampPanelWidth('right', 9999)).toBe(PANEL_LIMITS.right.max);
    expect(clampPanelWidth('left', Number.NaN)).toBe(PANEL_LIMITS.left.initial);
  });

  it('remembers a width per side', () => {
    vi.stubGlobal('localStorage', memoryStorage());
    savePanelWidth('left', 300.4);
    expect(loadPanelWidth('left')).toBe(300);
    expect(loadPanelWidth('right')).toBe(PANEL_LIMITS.right.initial);
  });

  it('survives storage that throws', () => {
    vi.stubGlobal('localStorage', {
      getItem: () => null,
      setItem: () => {
        throw new Error('quota');
      },
    });
    expect(() => savePanelWidth('right', 320)).not.toThrow();
    expect(loadLeftTab()).toBe('screens');
  });
});

describe('search', () => {
  it('matches every word, in any order, ignoring case', () => {
    expect(matchesQuery('Primary Goal Quiz', 'quiz goal')).toBe(true);
    expect(matchesQuery('Primary Goal Quiz', 'quiz loader')).toBe(false);
    expect(matchesQuery('anything', '   ')).toBe(true);
  });
});

describe('flow assets', () => {
  it('lists media per screen with the block that uses it', () => {
    const assets = collectMediaAssets(DEMO_FLOW);
    expect(assets.length).toBeGreaterThan(0);
    for (const asset of assets) {
      const screen = DEMO_FLOW.screens.find((s) => s.id === asset.screenId);
      expect(screen).toBeDefined();
      if (asset.blockId) expect(screen!.blocks.some((b) => b.id === asset.blockId)).toBe(true);
    }
  });

  it('names image files by their file name and dedupes within a screen', () => {
    const flow = structuredClone(DEMO_FLOW) as Flow;
    const screen = flow.screens[0]!;
    const image = { kind: 'image_url' as const, url: 'https://cdn.example.com/a/hero%20shot.png', alt: 'x', width: 240, height: 160, fit: 'cover' as const };
    screen.blocks = [
      { id: 'm1', type: 'media', media: image, align: 'center' },
      { id: 'm2', type: 'media', media: image, align: 'center' },
    ] as typeof screen.blocks;
    const onScreen = collectMediaAssets(flow).filter((a) => a.screenId === screen.id);
    expect(onScreen.map((a) => a.label)).toEqual(['hero shot.png']);
  });

  it('lists theme colors in upper-case hex', () => {
    const colors = collectColorAssets(DEMO_FLOW.theme);
    expect(colors[0]?.token).toBe('primary');
    expect(colors.every((c) => /^#[0-9A-F]{6,8}$/.test(c.value))).toBe(true);
  });
});
