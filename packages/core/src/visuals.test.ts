import { describe, expect, it } from 'vitest';
import {
  Icon3DNameSchema,
  ICON_3D_COLORS,
  ILLUSTRATION_HEIGHT,
  ILLUSTRATION_SHAPES,
  ILLUSTRATION_WIDTH,
  IllustrationNameSchema,
  backgroundFillCss,
  darkerAccent,
} from './index.js';

describe('built-in visuals', () => {
  it('writes gradients that browsers and React Native both read, with stops in order', () => {
    const stops = [
      { id: 'b', color: '#000', position: 100, opacity: 50 },
      { id: 'a', color: '#FF7A59', position: 0, opacity: 100 },
    ];
    expect(backgroundFillCss({ kind: 'linear', angle: 160, stops })).toBe('linear-gradient(160deg, rgba(255, 122, 89, 1) 0%, rgba(0, 0, 0, 0.5) 100%)');
    expect(backgroundFillCss({ kind: 'radial', stops })).toMatch(/^radial-gradient\(circle at 50% 25%, /);
    expect(backgroundFillCss({ kind: 'solid', color: '#123456' })).toBe('#123456');
  });

  it('has a picture for every name in the schema, that starts inside its box', () => {
    expect(Object.keys(ICON_3D_COLORS).sort()).toEqual([...Icon3DNameSchema.options].sort());
    expect(Object.keys(ILLUSTRATION_SHAPES).sort()).toEqual([...IllustrationNameSchema.options].sort());
    for (const [name, shapes] of Object.entries(ILLUSTRATION_SHAPES)) {
      for (const shape of shapes) {
        const points = shape.kind === 'line' ? shape.points : shape.kind === 'rect' ? [[shape.x, shape.y]] : [[shape.cx, Math.min(shape.cy, shape.cy - shape.ry)]];
        for (const [x, y] of points) {
          expect(x! >= 0 && x! <= ILLUSTRATION_WIDTH && y! >= 0 && y! <= ILLUSTRATION_HEIGHT, `${name} ${JSON.stringify(shape)}`).toBe(true);
        }
      }
    }
  });

  it('darkens short and long hex colors', () => {
    expect(darkerAccent('#FFF')).toBe('rgb(158, 158, 158)');
    expect(darkerAccent('#FF0000')).toBe('rgb(158, 0, 0)');
  });
});
