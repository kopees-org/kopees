import type { Interaction, Screen } from './schema.js';

/**
 * How the phone is pulled, in g, with Android's signs: upright and still is y 1, flat on a table with
 * the screen up is z 1. iOS gives the opposite signs.
 */
export interface Acceleration {
  x: number;
  y: number;
  z: number;
}

/** From -1 to 1. x is 1 when the right side is down, y is 1 when the top leans back. */
export interface Tilt {
  x: number;
  y: number;
}

/** This much more or less than the earth's pull is a jolt. */
const JOLT_G = 1.2;
const JOLTS = 3;
const JOLTS_WITHIN_MS = 1000;
/** Jolts closer together are one. */
const JOLT_GAP_MS = 80;
/** After a shake, the next one starts from nothing. */
const REST_MS = 1000;
/** Tilted this far (20 degrees), things have moved all the way. */
const FULL_TILT = (20 * Math.PI) / 180;
/** Smooths a trembling hand. */
const SMOOTH_MS = 100;
/** How people hold the phone becomes the middle again after a while. */
const SETTLE_MS = 4000;

const clamp = (x: number, most: number) => Math.min(most, Math.max(-most, x));

/** Finds shakes and tilts in what the phone's sensor says. All SDKs do it the same way. */
export function createMotionReader(): (pull: Acceleration, atMs: number) => { shaken: boolean; tilt: Tilt } {
  let jolts: number[] = [];
  let quietUntil = -Infinity;
  let last: number | undefined;
  const now = { x: 0, y: 0 };
  const middle = { x: 0, y: 0 };

  return ({ x, y, z }, atMs) => {
    const strength = Math.sqrt(x * x + y * y + z * z);
    let shaken = false;
    if (Math.abs(strength - 1) > JOLT_G && atMs >= quietUntil && atMs - (jolts.at(-1) ?? -Infinity) >= JOLT_GAP_MS) {
      jolts = [...jolts.filter((at) => atMs - at < JOLTS_WITHIN_MS), atMs];
      if (jolts.length >= JOLTS) {
        shaken = true;
        jolts = [];
        quietUntil = atMs + REST_MS;
      }
    }

    const angle = { x: -Math.asin(clamp(x, 1)), y: Math.atan2(z, Math.max(0, y)) };
    const passed = last === undefined ? Infinity : Math.max(0, atMs - last);
    last = atMs;
    for (const axis of ['x', 'y'] as const) {
      now[axis] += (angle[axis] - now[axis]) * (1 - Math.exp(-passed / SMOOTH_MS));
      middle[axis] += (now[axis] - middle[axis]) * (1 - Math.exp(-passed / SETTLE_MS));
    }
    return { shaken, tilt: { x: clamp((now.x - middle.x) / FULL_TILT, 1), y: clamp((now.y - middle.y) / FULL_TILT, 1) } };
  };
}

/** The interaction that shaking the phone starts. */
export const interactionForShake = (screen: Screen): Interaction | undefined => screen.interactions?.find((i) => i.on === 'shake');

/** Whether something on the screen moves when the phone is tilted. */
export const followsTilt = (screen: Screen): boolean =>
  [...(screen.backgroundMedia?.layers ?? []), ...(screen.decor?.items ?? [])].some((part) => !!part.tilt);

/** How much bigger a background layer is drawn, so its edges stay out of sight when it moves. */
export const tiltCover = (tilt: number | undefined): number => 1 + (2 * Math.abs(tilt ?? 0)) / 100;

/** The screen with another tilt for one layer or sticker, in light and dark mode. */
export function withTilt(screen: Screen, target: string, tilt: number): Screen {
  const change = <T extends { id: string }>(kind: string, items: T[]): T[] => items.map((item) => (target === `${kind}:${item.id}` ? { ...item, tilt: tilt || undefined } : item));
  const look = <T extends { decor?: Screen['decor'] | null; backgroundMedia?: Screen['backgroundMedia'] | null }>(part: T): T => ({
    ...part,
    ...(part.decor && { decor: { ...part.decor, items: change('sticker', part.decor.items) } }),
    ...(part.backgroundMedia?.layers && { backgroundMedia: { ...part.backgroundMedia, layers: change('layer', part.backgroundMedia.layers) } }),
  });
  const { modes } = screen;
  return { ...look(screen), ...(modes && { modes: { ...modes, ...(modes.light && { light: look(modes.light) }), ...(modes.dark && { dark: look(modes.dark) }) } }) };
}
