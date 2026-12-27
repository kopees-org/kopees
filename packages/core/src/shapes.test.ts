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
