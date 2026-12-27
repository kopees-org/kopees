import { describe, expect, it } from 'vitest';
import { BlockSchema, SHAPE_KINDS } from '@kopees/core';
import { drawShape, layoutAfterResize, newShape, resizeShape, SHAPE_TOOLS, shapeBlock } from './shapeTools';

const at = (x: number, y: number) => ({ x, y });

describe('shape tools', () => {
  it('has a tool for every shape, and makes blocks the format accepts', () => {
    expect(SHAPE_TOOLS.map((t) => t.kind).sort()).toEqual([...SHAPE_KINDS].sort());
    for (const kind of SHAPE_KINDS) expect(BlockSchema.parse(shapeBlock(newShape(kind)))).toMatchObject({ type: 'spacer', heightPx: 4, shape: { kind } });
  });

  it('draws in any direction, and one of the usual size on a click', () => {
    expect(drawShape('rectangle', at(100, 100), at(40, 180))).toMatchObject({ shape: { width: 60, height: 80 }, center: { x: 70, y: 140 } });
    expect(drawShape('ellipse', at(10, 10), at(11, 11))).toMatchObject({ shape: { width: 120, height: 120 }, center: { x: 10, y: 10 } });
  });

  it('keeps a square with Shift, and always for shapes that need one', () => {
    expect(drawShape('rectangle', at(0, 0), at(50, 20), { even: true }).shape).toMatchObject({ width: 50, height: 50 });
    expect(drawShape('star', at(0, 0), at(50, 20)).shape).toMatchObject({ width: 50, height: 50 });
    expect(drawShape('rectangle', at(100, 100), at(130, 120), { middle: true })).toMatchObject({ shape: { width: 60, height: 40 }, center: { x: 100, y: 100 } });
  });

  it('draws a line between two points', () => {
    const line = drawShape('line', at(0, 0), at(30, 40));
    expect(line.shape).toMatchObject({ width: 50, rotate: 53, strokeWidth: 3 });
    expect(line.center.x).toBeCloseTo(15);
    expect(line.center.y).toBeCloseTo(20);
    expect(drawShape('arrow', at(0, 0), at(-100, 8), { even: true }).shape.rotate).toBe(-180);
  });

  it('resizes from a corner with the other one in place', () => {
    const before = { shape: { ...newShape('rectangle'), width: 100, height: 60 }, center: at(100, 100) };
    const after = resizeShape(before, { x: -1, y: -1 }, -20, 10);
    expect(after).toMatchObject({ shape: { width: 120, height: 50 }, center: { x: 90, y: 105 } });
    expect(resizeShape(before, { x: 1, y: 1 }, 50, 0, { even: true }).shape).toMatchObject({ width: 150, height: 90 });
    expect(resizeShape(before, { x: 1, y: 0 }, -500, 0).shape.width).toBe(8);
  });

  it('follows the pointer on a turned shape', () => {
    const before = { shape: { ...newShape('rectangle'), width: 100, height: 60, rotate: 90 }, center: at(0, 0) };
    // Turned a quarter, its right side looks down.
    const after = resizeShape(before, { x: 1, y: 0 }, 0, 20);
    expect(after.shape).toMatchObject({ width: 120, height: 60 });
    expect(after.center.x).toBeCloseTo(0);
    expect(after.center.y).toBeCloseTo(10);
  });

  it('moves one end of a line', () => {
    const before = drawShape('line', at(0, 0), at(100, 0));
    const after = resizeShape(before, { x: 1, y: 0 }, -100, 100);
    expect(after.shape).toMatchObject({ width: 100, rotate: 90 });
    expect(after.center.x).toBeCloseTo(0);
    expect(after.center.y).toBeCloseTo(50);
    const start = resizeShape(before, { x: -1, y: 0 }, 40, 0);
    expect(start).toMatchObject({ shape: { width: 60, rotate: 0 }, center: { x: 70, y: 0 } });
  });

  it('turns the new place into offsets for every way to pin', () => {
    const before = { shape: { ...newShape('rectangle'), width: 100, height: 60 }, center: at(100, 100) };
    const after = resizeShape(before, { x: 1, y: 1 }, 20, 10);
    const base = shapeBlock(before.shape, { offsetX: 0, offsetY: 0 }).layout!;
    expect(layoutAfterResize(base, before, after)).toMatchObject({ offsetX: 10, offsetY: 0 });
    expect(layoutAfterResize({ ...base, horizontalAlign: 'left', verticalAlign: 'bottom' }, before, after)).toMatchObject({ offsetX: 0, offsetY: 10 });
    expect(layoutAfterResize({ ...base, verticalAlign: 'flow' }, before, after).offsetY).toBe(0);
  });
});
