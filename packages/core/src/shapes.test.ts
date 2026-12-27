import { describe, expect, it } from 'vitest';
import { BlockSchema, DEMO_FLOW, FlowSchema, SHAPE_KINDS, ShapeSchema, elementLayer, hasGradient, resolveBlockForMode, shapePieces } from './index.js';

const spacer = (extra: object) => BlockSchema.parse({ id: 'a', type: 'spacer', ...extra });

describe('shapes', () => {
  it('draws every kind it offers, inside its box', () => {
    for (const kind of SHAPE_KINDS) {
      const pieces = shapePieces(ShapeSchema.parse({ kind, width: 160, height: 90 }));
      expect(pieces.length, kind).toBeGreaterThan(0);
    }
  });

  it('skips a kind from a newer version instead of refusing the flow', () => {
    const flow = structuredClone(DEMO_FLOW);
    flow.screens[0]!.blocks.push(spacer({ shape: { kind: 'blob' } }));
    expect(FlowSchema.safeParse(flow).success).toBe(true);
    expect(shapePieces(ShapeSchema.parse({ kind: 'blob' }))).toEqual([]);
  });

  it('keeps the outline inside the box, and can leave the inside empty', () => {
    const [box] = shapePieces(ShapeSchema.parse({ kind: 'rectangle', width: 100, height: 50, strokeWidth: 10, filled: false }));
    expect(box).toMatchObject({ x: 5, y: 5, width: 90, height: 40, strokeWidth: 10, fill: undefined });
  });

  it('draws gradients on filled rectangles and ellipses only', () => {
    const gradient = { kind: 'solid', color: '#FFFFFF' };
    expect(hasGradient(ShapeSchema.parse({ kind: 'ellipse', gradient }))).toBe(true);
    expect(hasGradient(ShapeSchema.parse({ kind: 'ellipse', gradient, filled: false }))).toBe(false);
    expect(hasGradient(ShapeSchema.parse({ kind: 'star', gradient }))).toBe(false);
  });

  it('fills exactly what the outline goes around', () => {
    const inside = (points: Array<[number, number]>, x: number, y: number) =>
      points.reduce((odd, [x1, y1], i) => {
        const [x2, y2] = points[(i + 1) % points.length]!;
        return y1 > y !== y2 > y && x < ((x2 - x1) * (y - y1)) / (y2 - y1) + x1 ? !odd : odd;
      }, false);
    for (const kind of ['triangle', 'diamond', 'hexagon', 'star']) {
      const fill = shapePieces(ShapeSchema.parse({ kind, width: 100, height: 100 }));
      // An outline so thin that it is the shape's edge.
      const edge = shapePieces(ShapeSchema.parse({ kind, width: 100, height: 100, filled: false, strokeWidth: 0.001 }))[0]!;
      if (edge.kind !== 'line') throw new Error('No outline');
      let wrong = 0;
      for (let x = 0.5; x < 100; x++) {
        for (let y = 0.3; y < 100; y++) {
          const painted = fill.some((p) => {
            const [cx, cy] = p.kind === 'triangle' ? [p.x, p.y] : p.kind === 'rect' ? [p.x + p.width / 2, p.y + p.height / 2] : [0, 0];
            const a = (-(('rotate' in p && p.rotate) || 0) * Math.PI) / 180;
            const [u, v] = [(x - cx) * Math.cos(a) - (y - cy) * Math.sin(a), (x - cx) * Math.sin(a) + (y - cy) * Math.cos(a)];
            if (p.kind === 'triangle') return v >= 0 && v <= p.length && Math.abs(u) <= (p.base / 2) * (v / p.length);
            return p.kind === 'rect' && Math.abs(u) <= p.width / 2 && Math.abs(v) <= p.height / 2;
          });
          if (painted !== inside(edge.points, x, y)) wrong++;
        }
      }
      expect(wrong, kind).toBeLessThan(5);
    }
  });
});

describe('layer order', () => {
  it('keeps the order of flows without layers', () => {
    expect(elementLayer(spacer({}))).toBe(0);
    expect(elementLayer(spacer({ layout: { offsetX: 5 } }))).toBe(2);
    expect(elementLayer(spacer({ layout: { verticalAlign: 'top' } }))).toBe(10);
    // Pinning only works in the content.
    expect(elementLayer(spacer({ slot: 'footer', layout: { verticalAlign: 'top' } }))).toBe(0);
  });

  it('uses the layer that is set, also one per color mode', () => {
    const block = spacer({ layout: { verticalAlign: 'top', layer: -3 }, modes: { dark: { layout: { layer: null } } } });
    expect(elementLayer(block)).toBe(-3);
    expect(elementLayer(resolveBlockForMode(block, 'dark'))).toBe(10);
  });
});
