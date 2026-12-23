import { describe, expect, it } from 'vitest';
import { androidInsets, coversScreen } from './androidInsets.js';

describe('Android system bars', () => {
  it('adds space only when the flow lies behind them', () => {
    expect(androidInsets(undefined, true, [45, 45])).toEqual({ top: 45, bottom: 30 });
    expect(androidInsets(undefined, false, [45, 45])).toEqual({ top: 0, bottom: 0 });
  });

  it('copes with a height that was read too early, or not at all', () => {
    expect(androidInsets(undefined, true, [0, 38]).top).toBe(38);
    expect(androidInsets(undefined, true, [0, undefined]).top).toBe(32);
    expect(androidInsets(undefined, true, [null, NaN]).top).toBe(32);
  });

  it('uses the numbers an app passes, also zero', () => {
    expect(androidInsets({ top: 50, bottom: 0 }, false, [24])).toEqual({ top: 50, bottom: 0 });
    expect(androidInsets({ top: 0 }, true, [24])).toEqual({ top: 0, bottom: 30 });
  });

  it('knows when the flow fills the screen, also with the keyboard open', () => {
    const full = { width: 412, height: 914.6 };
    expect(coversScreen(null, full, 915)).toBe(true);
    // The app already keeps clear of the bars, or shows the flow in a part of the screen.
    expect(coversScreen(null, { width: 412, height: 867 }, 915)).toBe(false);
    expect(coversScreen({ width: 412, covers: true }, { width: 412, height: 560 }, 915)).toBe(true);
    // Turned on its side.
    expect(coversScreen({ width: 412, covers: true }, { width: 915, height: 364 }, 412)).toBe(false);
  });
});
