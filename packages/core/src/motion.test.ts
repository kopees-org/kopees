import { describe, expect, it } from 'vitest';
import { createMotionReader, followsTilt, interactionForShake, tiltCover, withTilt, type Acceleration } from './motion.js';
import { ScreenSchema } from './schema.js';

const upright: Acceleration = { x: 0, y: 1, z: 0 };
/** One reading every 20 ms. */
const shakes = (pulls: Acceleration[]) => {
  const read = createMotionReader();
  return pulls.filter((pull, i) => read(pull, i * 20).shaken).length;
};
const repeat = (count: number, at: (i: number) => Acceleration) => Array.from({ length: count }, (_, i) => at(i));

describe('shaking', () => {
  it('counts a back and forth as one shake', () => {
    expect(shakes(repeat(30, (i) => (i % 5 < 2 ? { x: i % 10 < 5 ? 3 : -3, y: 1, z: 0 } : upright)))).toBe(1);
  });
  it('is not walking, one knock, or turning the phone', () => {
    expect(shakes(repeat(200, (i) => ({ x: 0, y: 1 + 0.6 * Math.sin(i / 4), z: 0 })))).toBe(0);
    expect(shakes(repeat(50, (i) => (i < 3 ? { x: 4, y: 0, z: 0 } : upright)))).toBe(0);
    expect(shakes(repeat(100, (i) => ({ x: Math.sin(i / 8), y: Math.cos(i / 8), z: 0 })))).toBe(0);
  });
});

describe('tilting', () => {
  it('starts in the middle, follows the phone, and settles', () => {
    const read = createMotionReader();
    // Held at an angle from the start: that is the middle.
    expect(read({ x: 0.1, y: 0.7, z: 0.7 }, 0).tilt).toEqual({ x: 0, y: 0 });
    for (let t = 20; t < 500; t += 20) read({ x: 0.1, y: 0.7, z: 0.7 }, t);
    let tilt = { x: 0, y: 0 };
    for (let t = 500; t < 900; t += 20) ({ tilt } = read({ x: -0.6, y: 0.6, z: 0.5 }, t));
    // The right side is down, and the top came forward a little.
    expect(tilt.x).toBe(1);
    expect(tilt.y).toBeLessThan(0);
    for (let t = 900; t < 30_000; t += 20) ({ tilt } = read({ x: -0.6, y: 0.6, z: 0.5 }, t));
    expect(Math.abs(tilt.x)).toBeLessThan(0.01);
  });
});

describe('screens', () => {
  const screen = (given: object) => ScreenSchema.parse({ id: 's', name: 'S', blocks: [{ id: 'g', type: 'spacer' }], ...given });
  it('say what they listen to', () => {
    expect(followsTilt(screen({}))).toBe(false);
    expect(followsTilt(screen({ decor: { items: [{ id: 'a', sticker: '⭐', tilt: 4 }] } }))).toBe(true);
    expect(interactionForShake(screen({ interactions: [{ id: 'a', on: 'shake' }] }))?.id).toBe('a');
    expect(tiltCover(-5)).toBe(1.1);
    expect(tiltCover(undefined)).toBe(1);
  });
  it('change a tilt in light and dark mode', () => {
    const decor = { items: [{ id: 'a', sticker: '⭐' }, { id: 'b', sticker: '🌙' }] };
    const before = screen({ decor, modes: { dark: { decor } } });
    const after = withTilt(before, 'sticker:b', 5);
    expect(after.decor?.items.map((i) => i.tilt)).toEqual([undefined, 5]);
    expect(after.modes?.dark?.decor?.items.map((i) => i.tilt)).toEqual([undefined, 5]);
    expect(followsTilt(withTilt(after, 'sticker:b', 0))).toBe(false);
  });
});
