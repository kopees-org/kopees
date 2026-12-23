/** Space to keep free of buttons and text, in dp. */
export interface ScreenInsets {
  top: number;
  bottom: number;
}

/** A usual status bar, for when Android doesn't say how tall it is. */
const USUAL_STATUS_BAR = 32;
/** With the 18 already below the button, this clears Android's three navigation buttons (48). */
const NAVIGATION_BAR = 30;

/**
 * Whether the flow lies behind Android's system bars: it does when it's as tall as the screen.
 * Stays true when the flow gets shorter at the same width, because that's the keyboard.
 */
export function coversScreen(before: { width: number; covers: boolean } | null, layout: { width: number; height: number }, screenHeight: number): boolean {
  if (layout.height >= screenHeight - 1) return true;
  return before !== null && before.width === layout.width && before.covers;
}

/** The app's own numbers win. Without them, only a flow behind the system bars needs space. */
export function androidInsets(given: Partial<ScreenInsets> | undefined, covers: boolean, statusBarHeights: unknown[]): ScreenInsets {
  const known = Math.max(0, ...statusBarHeights.filter((h): h is number => typeof h === 'number' && Number.isFinite(h)));
  return {
    top: given?.top ?? (covers ? known || USUAL_STATUS_BAR : 0),
    bottom: given?.bottom ?? (covers ? NAVIGATION_BAR : 0),
  };
}
