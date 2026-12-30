import React, { createContext, useContext, useEffect, useRef, useState } from 'react';
import { Animated, Easing, Platform } from 'react-native';
import { followsTilt, interactionForShake, tiltCover, type Screen } from '@kopees/core';
import { glideMs, watchPhone, type WatchMotion } from './watchPhone.js';

const TiltContext = createContext<Animated.ValueXY | null>(null);

/** Listens to how the phone moves, only on screens that react to shaking or tilting. */
export function PhoneMotion({ screen, reduceMotion, watch, onShake, children }: { screen: Screen; reduceMotion: boolean; watch: WatchMotion | undefined; onShake: () => void; children: React.ReactNode }) {
  // Native from the start: through React, every reading would draw the whole screen again.
  const [tilt] = useState(() => new Animated.ValueXY({ x: 0, y: 0 }, { useNativeDriver: true }));
  const latest = useRef({ watch, onShake });
  latest.current = { watch, onShake };
  const shakes = !!interactionForShake(screen);
  const tilts = !reduceMotion && followsTilt(screen);
  const canWatch = !!watch;

  useEffect(() => {
    if (!canWatch || (!shakes && !tilts)) return;
    let last = Date.now();
    const stop = watchPhone(
      (listener) => latest.current.watch!(listener),
      Platform.OS,
      (found) => {
        if (!tilts) return;
        const now = Date.now();
        const duration = glideMs(now - last);
        last = now;
        if (duration) Animated.timing(tilt, { toValue: found, duration, easing: Easing.linear, useNativeDriver: true }).start();
        else tilt.setValue(found);
      },
      () => latest.current.onShake(),
    );
    return () => {
      stop();
      tilt.setValue({ x: 0, y: 0 });
    };
  }, [canWatch, shakes, tilts, screen.id, tilt]);

  return <TiltContext.Provider value={tilts ? tilt : null}>{children}</TiltContext.Provider>;
}

/** What moves something with the phone, by `amount` percent of the screen's width. With `covers`, its edges stay out of sight. */
export function useTilt(amount: number | undefined, width: number, covers = false) {
  const tilt = useContext(TiltContext);
  if (!tilt || !amount) return undefined;
  const reach = (amount / 100) * width;
  return { transform: [{ translateX: Animated.multiply(tilt.x, reach) }, { translateY: Animated.multiply(tilt.y, reach) }, { scale: covers ? tiltCover(amount) : 1 }] };
}
