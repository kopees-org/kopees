import type { InteractionStep, Pose, TimedStep } from '@kopees/core';

type Key = keyof Pose;

/** What moves things: React Native's `Animated` in the app. */
interface Mover {
  set: (target: string, key: Key, to: number) => void;
  /** Starts now, from where the value is, and returns how to stop. */
  move: (target: string, key: Key, to: number, durationMs: number, easing: InteractionStep['easing']) => () => void;
}

/**
 * Starts each step when it's its turn, and returns how to stop them all. A step can't be started
 * early with a delay: a value has one animation at a time, so that would end the step before it.
 */
export function startMoves(steps: TimedStep[], keys: Key[], { set, move }: Mover): () => void {
  const timers: Array<ReturnType<typeof setTimeout>> = [];
  const stops = new Map<string, () => void>();
  for (const { step, target, startMs, endMs } of steps) {
    const begin = () => {
      for (const key of keys) {
        const to = step[key];
        if (to === undefined) continue;
        if (endMs === startMs) set(target, key, to);
        else stops.set(`${target} ${key}`, move(target, key, to, endMs - startMs, step.easing));
      }
    };
    // At once, before the screen is drawn: something can start out of sight.
    if (startMs === 0) begin();
    else timers.push(setTimeout(begin, startMs));
  }
  return () => {
    timers.forEach(clearTimeout);
    for (const stop of stops.values()) stop();
  };
}
