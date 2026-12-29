import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { InteractionSoundSchema } from '@kopees/core';
import { createSounds, type PlaySound } from './sounds';

const sound = (given: object) => InteractionSoundSchema.parse({ source: 'https://example.com/a.mp3', ...given });

describe('sounds', () => {
  beforeEach(() => void vi.useFakeTimers());
  afterEach(() => void vi.useRealTimers());

  it('plays short ones to their end and stops loops when people leave the screen', () => {
    const stop = vi.fn();
    const play = vi.fn<PlaySound>(() => stop);
    const sounds = createSounds(() => play);
    sounds.play(sound({ volume: 40 }));
    expect(play).toHaveBeenLastCalledWith({ url: 'https://example.com/a.mp3', volume: 0.4, loop: false });
    sounds.leaveScreen();
    expect(stop).not.toHaveBeenCalled();
    sounds.play(sound({ loop: true }));
    sounds.play(sound({ loop: true }));
    expect(play).toHaveBeenCalledTimes(2);
    sounds.leaveScreen();
    expect(stop).toHaveBeenCalledTimes(1);
  });

  it('waits, unless the loop or the flow is gone by then', () => {
    const play = vi.fn<PlaySound>();
    const sounds = createSounds(() => play);
    sounds.play(sound({ delayMs: 300 }));
    sounds.play(sound({ delayMs: 300, loop: true, source: 'rain' }));
    sounds.leaveScreen();
    vi.advanceTimersByTime(300);
    expect(play.mock.calls.map(([s]) => s.loop)).toEqual([false]);
    sounds.play(sound({ delayMs: 300 }));
    sounds.close();
    vi.advanceTimersByTime(300);
    expect(play).toHaveBeenCalledTimes(1);
  });

  it('never breaks the flow', () => {
    const sounds = createSounds(() => () => {
      throw new Error('no speaker');
    });
    expect(() => sounds.play(sound({ loop: true }))).not.toThrow();
    expect(() => sounds.leaveScreen()).not.toThrow();
    expect(() => createSounds(() => undefined).play(sound({}))).not.toThrow();
  });
});
