import { soundUrl, type InteractionSound } from '@kopees/core';

/** Plays a sound with the player your app uses, and returns how to stop it. */
export type PlaySound = (sound: { url: string; /** From 0 to 1. */ volume: number; /** Goes on until it is stopped. */ loop: boolean }) => (() => void) | void;

/** The sounds of a flow. Loops end when people leave the screen; the others play to their end. */
export function createSounds(playSound: () => PlaySound | undefined) {
  const loops = new Map<string, (() => void) | void>();
  const waiting = new Set<{ timer: ReturnType<typeof setTimeout>; loop: boolean }>();
  const drop = (gone: (sound: { loop: boolean }) => boolean) => {
    for (const each of waiting) {
      if (!gone(each)) continue;
      clearTimeout(each.timer);
      waiting.delete(each);
    }
  };
  const attempt = (action: () => void) => {
    try {
      action();
    } catch {
      // A sound never gets in the way of the flow.
    }
  };
  const leaveScreen = () => {
    drop((sound) => sound.loop);
    for (const stop of loops.values()) attempt(() => stop?.());
    loops.clear();
  };
  return {
    leaveScreen,
    close: () => {
      drop(() => true);
      leaveScreen();
    },
    play: (sound: InteractionSound | undefined) => {
      const url = sound && soundUrl(sound.source);
      if (!url || !playSound() || (sound.loop && loops.has(url))) return;
      if (sound.loop) loops.set(url, undefined);
      const start = () => attempt(() => {
        const stop = playSound()?.({ url, volume: sound.volume / 100, loop: sound.loop });
        if (sound.loop) loops.set(url, stop);
      });
      if (sound.delayMs <= 0) return start();
      const entry = {
        loop: sound.loop,
        timer: setTimeout(() => {
          waiting.delete(entry);
          start();
        }, sound.delayMs),
      };
      waiting.add(entry);
    },
  };
}
