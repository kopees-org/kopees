import { createMotionReader, type Acceleration, type Tilt } from '@kopees/core';

/** Calls the listener with what the phone's accelerometer says, in g, and returns how to stop. */
export type WatchMotion = (listener: (pull: Acceleration) => void) => () => void;

/** With a slow sensor, things glide to each reading instead of jumping: how long, by the time since the last one. */
export const glideMs = (sinceLastMs: number): number => (sinceLastMs > 40 ? Math.min(250, sinceLastMs) : 0);

/** Finds shakes and tilts in the app's sensor. An app whose sensor fails just doesn't react. */
export function watchPhone(watch: WatchMotion, os: string, onTilt: (tilt: Tilt) => void, onShake: () => void): () => void {
  const read = createMotionReader();
  // iOS and Android give opposite signs.
  const sign = os === 'ios' ? -1 : 1;
  let stop: (() => void) | undefined;
  let stopped = false;
  try {
    stop = watch(({ x, y, z }) => {
      if (stopped) return;
      const found = read({ x: sign * x, y: sign * y, z: sign * z }, Date.now());
      onTilt(found.tilt);
      if (found.shaken) onShake();
    });
  } catch (error) {
    console.warn('[Kopees] watchMotion failed:', error);
  }
  return () => {
    stopped = true;
    try {
      stop?.();
    } catch (error) {
      console.warn('[Kopees] watchMotion failed to stop:', error);
    }
  };
}
