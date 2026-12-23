import { createContext } from 'react';
import type { ScreenAnimation } from '@kopees/core';

/** Whether the phone's "reduce motion" setting is on. */
export const ReduceMotionContext = createContext(false);

/** Where a screen starts before it moves into place. */
export interface ScreenStart {
  opacity: number;
  translateX: number;
  translateY: number;
  scale: number;
}

/** Null when the screen just appears. With "reduce motion" on, a screen fades and doesn't move. */
export function screenStart(transition: ScreenAnimation['transition'], reduceMotion: boolean): ScreenStart | null {
  if (transition === 'none') return null;
  const still: ScreenStart = { opacity: 0, translateX: 0, translateY: 0, scale: 1 };
  if (reduceMotion) return still;
  if (transition === 'slide_left') return { ...still, translateX: 28 };
  if (transition === 'slide_up') return { ...still, translateY: 24 };
  if (transition === 'scale') return { ...still, scale: 0.94 };
  return still;
}

/** The same curves as Studio's preview (`getAnimationEasingCss`), as cubic-bezier points. Springs aren't curves. */
export const EASING_CURVES = {
  ease_out: [0.16, 1, 0.3, 1],
  ease_in_out: [0.45, 0, 0.55, 1],
  linear: [0, 0, 1, 1],
} as const;
