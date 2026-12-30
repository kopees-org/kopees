import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { InteractionSchema, interactionTimeline } from '@kopees/core';
import { startMoves } from './interactionMoves.js';

const stepsOf = (steps: object[]) => interactionTimeline(InteractionSchema.parse({ id: 'i', on: 'tap', tapId: 'a', steps })).steps;
const step = (more: object) => ({ kind: 'sticker', id: 'a', ...more });

/** Like React Native's `Animated.Value`: a new animation ends the one that runs. */
function mover() {
  const log: string[] = [];
  const running = new Map<string, () => void>();
  const at = () => Math.round(performance.now() - start);
  const start = performance.now();
  return {
    log,
    set: (target: string, key: string, to: number) => {
      running.get(`${target} ${key}`)?.();
      log.push(`${at()} ${key}=${to}`);
    },
    move: (target: string, key: string, to: number, ms: number) => {
      const name = `${target} ${key}`;
      running.get(name)?.();
      const timer = setTimeout(() => {
        running.delete(name);
        log.push(`${at()} ${key}=${to}`);
      }, ms);
      const stop = () => {
        if (running.get(name) !== stop) return;
        clearTimeout(timer);
        running.delete(name);
        log.push(`${at()} ${key} stopped`);
      };
      running.set(name, stop);
      return stop;
    },
  };
}

describe('startMoves', () => {
  beforeEach(() => void vi.useFakeTimers());
  afterEach(() => void vi.useRealTimers());

  it('goes there and back', () => {
    const to = mover();
    startMoves(stepsOf([step({ y: -12, durationMs: 260 }), step({ y: 0, durationMs: 420 })]), ['y'], to);
    vi.advanceTimersByTime(1000);
    expect(to.log).toEqual(['260 y=-12', '680 y=0']);
  });

  it('turns around, then stands straight again at once', () => {
    const to = mover();
    startMoves(stepsOf([step({ rotate: 360, durationMs: 900 }), step({ rotate: 0, durationMs: 0 })]), ['rotate'], to);
    vi.advanceTimersByTime(1000);
    expect(to.log).toEqual(['900 rotate=360', '900 rotate=0']);
  });

  it('puts things in their first place before anything is drawn', () => {
    const to = mover();
    startMoves(stepsOf([step({ x: 100, durationMs: 0 }), step({ x: 0, durationMs: 300 })]), ['x'], to);
    expect(to.log).toEqual(['0 x=100']);
  });

  it('stops what runs and what waits', () => {
    const to = mover();
    const stop = startMoves(stepsOf([step({ y: -12, durationMs: 260 }), step({ y: 0, durationMs: 420 })]), ['y'], to);
    vi.advanceTimersByTime(100);
    stop();
    vi.advanceTimersByTime(1000);
    expect(to.log).toEqual(['100 y stopped']);
  });
});
