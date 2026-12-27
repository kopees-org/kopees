import { describe, expect, it } from 'vitest';
import {
  BlockSchema,
  DEMO_FLOW,
  DecorPatternSchema,
  FlowSchema,
  NumberPickerSchema,
  STICKER_BOX,
  STICKER_NAMES,
  STICKERS,
  applyBlockDiffToMode,
  driftOrder,
  formatPicked,
  patternShapes,
  pickerSteps,
  pickerSticker,
  pickerValue,
  readableOn,
  isCutout,
  stickerKind,
  stickerPath,
  validateFlowGraph,
  type Flow,
} from './index.js';

describe('stickers and patterns', () => {
  it('draws every sticker inside its box', () => {
    expect(STICKER_NAMES.length).toBeGreaterThanOrEqual(60);
    for (const [name, shapes] of Object.entries(STICKERS)) {
      expect(shapes.length, name).toBeGreaterThan(0);
      for (const shape of shapes) {
        const middle = shape.kind === 'line' ? shape.points[0]! : shape.kind === 'oval' ? [shape.cx, shape.cy] : [shape.x, shape.y];
        for (const n of middle) expect(n! >= -5 && n! <= STICKER_BOX + 5, `${name} ${JSON.stringify(shape)}`).toBe(true);
      }
    }
  });

  it('draws every pattern with a sane number of shapes', () => {
    for (const pattern of DecorPatternSchema.options) {
      const count = patternShapes(pattern, 393, 852, '#FFFFFF').length;
      if (pattern === 'none') expect(count).toBe(0);
      else expect(count > 0 && count <= 200, `${pattern}: ${count}`).toBe(true);
    }
  });

  it('tells drawn stickers, images, emoji and unknown names apart', () => {
    expect(stickerKind('avocado', STICKERS)).toBe('drawn');
    expect(stickerKind('https://example.com/a.png', STICKERS)).toBe('image');
    expect(stickerKind('🥑', STICKERS)).toBe('emoji');
    expect(['https://example.com/a.png', 'https://example.com/a.PNG?w=2', 'https://example.com/a.jpg#b.png', 'a.png', 'avocado'].map(isCutout)).toEqual([true, true, false, false, false]);
    // A name from a newer version, and names every object has.
    expect(stickerKind('spaceship_9', STICKERS)).toBe('none');
    expect(stickerKind('constructor', STICKERS)).toBe('none');
  });

  it('gives each sticker its own steady path', () => {
    const at = (i: number) => stickerPath({ y: 20, size: 60 }, i, 'float', 1);
    expect(at(0)).toEqual(at(0));
    expect(new Set([0, 1, 2, 3].map((i) => at(i).duration)).size).toBe(4);
    expect(stickerPath({ y: 20, size: 60 }, 0, 'fall', 2).duration).toBeCloseTo(stickerPath({ y: 20, size: 60 }, 0, 'fall', 1).duration / 2);
  });

  it('picks readable text for a card color', () => {
    expect(readableOn('#FFE08A')).toBe('#17181A');
    expect(readableOn('#fff')).toBe('#17181A');
    expect(readableOn('#1D1746')).toBe('#FFFFFF');
  });

  it('repeats cards until a drifting row is long enough', () => {
    expect(driftOrder(['a', 'b', 'c'], 0, 6)).toEqual(['a', 'b', 'c', 'a', 'b', 'c']);
    expect(driftOrder(['a'], 1, 3)).toEqual(['a', 'a', 'a']);
  });
});

describe('number picker', () => {
  const height = NumberPickerSchema.parse({ style: 'tall_ruler', min: 120, max: 220, step: 1, initial: 168, unit: 'cm', altUnit: 'ft_in' });

  it('starts at the initial number, then shows the answer', () => {
    expect(pickerValue(height, undefined)).toBe(168);
    expect(pickerValue(height, 181)).toBe(181);
    expect(pickerValue(height, 999)).toBe(220);
    expect(pickerValue(height, 'tall')).toBe(168);
  });

  it('says the number in the other unit', () => {
    expect(formatPicked(height, 168)).toEqual({ number: '168', unit: 'cm' });
    expect(formatPicked(height, 168, true)).toEqual({ number: '5′ 6″', unit: '' });
    expect(formatPicked({ ...height, altUnit: 'lb', unit: 'kg' }, 70, true)).toEqual({ number: '154', unit: 'lb' });
    expect(formatPicked({ ...height, unit: '' }, 12000)).toEqual({ number: '12,000', unit: '' });
  });

  it('keeps small steps clean and survives odd limits', () => {
    const kg = { ...height, min: 40, max: 160, step: 0.1, initial: 70.3 };
    expect(pickerValue(kg, 70.3)).toBe(70.3);
    expect(pickerSteps({ ...height, min: 0, max: 1_000_000, step: 0.1 })).toBeLessThanOrEqual(600);
    expect(pickerSteps({ ...height, min: 200, max: 100 })).toBeGreaterThanOrEqual(1);
  });

  it('changes the sticker along the way', () => {
    const slider = { ...height, min: 0, max: 10, step: 1, stickers: ['coin', 'jar', 'piggy'] };
    expect([0, 5, 10].map((v) => pickerSticker(slider, v))).toEqual(['coin', 'jar', 'piggy']);
    expect(pickerSticker(height, 170)).toBeUndefined();
  });
});

describe('sample reviews', () => {
  const quote = { author: 'Sample: Mia', quote: 'Lovely.' };
  const withReviews = (sample?: boolean): Flow =>
    FlowSchema.parse({
      ...DEMO_FLOW,
      screens: DEMO_FLOW.screens.map((s, i) => (i === 0 ? { ...s, blocks: [...s.blocks, { id: 'reviews', type: 'social_proof', testimonials: [quote], sample }] } : s)),
    });

  it('stop a flow from publishing until they are replaced', () => {
    expect(validateFlowGraph(withReviews(true)).map((i) => i.code)).toEqual(['sample_reviews']);
    expect(validateFlowGraph(withReviews(false))).toEqual([]);
    expect(validateFlowGraph(withReviews())).toEqual([]);
  });

  it('are samples in light and dark alike', () => {
    const block = BlockSchema.parse({ id: 'r', type: 'social_proof', testimonials: [quote], sample: true });
    const next = applyBlockDiffToMode(block, block, { ...block, sample: undefined } as typeof block, 'light') as Record<string, unknown>;
    expect(JSON.stringify(next)).not.toContain('"sample":true');
  });
});

it('still reads flows made before these existed', () => {
  expect(FlowSchema.parse(JSON.parse(JSON.stringify(DEMO_FLOW)))).toEqual(FlowSchema.parse(DEMO_FLOW));
});
