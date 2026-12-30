import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { Acceleration } from '@kopees/core';
import { glideMs, watchPhone } from './watchPhone';

beforeEach(() => void vi.useFakeTimers());
afterEach(() => void vi.useRealTimers());

describe('watchPhone', () => {
  const phone = (os: string) => {
    let say: (pull: Acceleration) => void = () => {};
    const [unsubscribe, onTilt, onShake] = [vi.fn(), vi.fn(), vi.fn()];
    const stop = watchPhone((listener) => ((say = listener), unsubscribe), os, onTilt, onShake);
    const feel = (pull: Acceleration) => (vi.advanceTimersByTime(100), say(pull));
    return { feel, stop, unsubscribe, onTilt, onShake };
  };

  it('finds a shake, and stops when the screen is left', () => {
    const { feel, stop, unsubscribe, onShake } = phone('android');
    for (let i = 0; i < 3; i++) feel({ x: 3, y: 1, z: 0 });
    expect(onShake).toHaveBeenCalledTimes(1);
    stop();
    expect(unsubscribe).toHaveBeenCalledTimes(1);
    vi.advanceTimersByTime(2000);
    for (let i = 0; i < 3; i++) feel({ x: 3, y: 1, z: 0 });
    expect(onShake).toHaveBeenCalledTimes(1);
  });

  it('tilts the same way on iOS, where the signs are the opposite', () => {
    for (const [os, sign] of [['android', 1], ['ios', -1]] as const) {
      const { feel, onTilt } = phone(os);
      feel({ x: 0, y: sign, z: 0 });
      feel({ x: -0.5 * sign, y: 0.8 * sign, z: 0 });
      expect(onTilt.mock.lastCall?.[0].x).toBeGreaterThan(0.5);
    }
  });

  it('survives a sensor that fails', () => {
    vi.spyOn(console, 'warn').mockImplementation(() => {});
    const stop = watchPhone(() => { throw new Error('no sensor'); }, 'ios', () => {}, () => {});
    expect(stop).not.toThrow();
  });

  it('glides between the readings of a slow sensor', () => {
    expect(glideMs(20)).toBe(0);
    expect(glideMs(200)).toBe(200);
    expect(glideMs(60_000)).toBe(250);
  });
});
