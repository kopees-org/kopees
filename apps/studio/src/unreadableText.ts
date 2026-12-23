import { getHexLuminance, resolveFlowTheme, resolveScreenForMode, type BackgroundFill, type Block, type ColorMode, type Flow } from '@kopees/core';

export interface UnreadableText {
  mode: ColorMode;
  screenId: string;
  screenName: string;
  /** Null for the screen's own button. */
  blockId: string | null;
  text: string;
}

/** Below this, text all but disappears. Accessibility rules ask for at least 3 to 4.5. */
const LOWEST_CONTRAST = 2;

function contrast(a: string, b: string): number {
  const [hi, lo] = [getHexLuminance(a), getHexLuminance(b)].sort((x, y) => y - x) as [number, number];
  return (hi + 0.05) / (lo + 0.05);
}

/** Every color text can lie on. */
const colorsOf = (fill: BackgroundFill | undefined, fallback: string): string[] =>
  !fill ? [fallback] : fill.kind === 'solid' ? [fill.color] : fill.stops.map((s) => (s.opacity < 50 ? fallback : s.color));

/** The text of an option list or a text element, the way the SDK colors it. */
function textsOf(block: Block): { text: string; color?: string; onCard: boolean }[] {
  const own = block.layout?.textColor;
  switch (block.type) {
    case 'heading':
    case 'subtext':
      return [{ text: block.text, color: block.textColor ?? own, onCard: false }];
    case 'quiz_single':
    case 'quiz_multi':
      return [
        ...(block.question ? [{ text: block.question, color: own, onCard: false }] : []),
        ...block.options.slice(0, 1).map((o) => ({ text: o.label, color: own, onCard: true })),
      ];
    default:
      return [];
  }
}

/**
 * Text people can't see in light or dark mode, such as white on white. Only what's certain: it
 * skips text on photos, and gradients where the text shows on some part.
 */
export function findUnreadableText(flow: Flow): UnreadableText[] {
  return (['light', 'dark'] as const).flatMap((mode) => {
    const theme = resolveFlowTheme(flow, mode);
    return flow.screens.flatMap((raw) => {
      const screen = resolveScreenForMode(raw, mode);
      const behind = screen.backgroundMedia ? [] : colorsOf(screen.backgroundFill ?? theme.backgroundFill, theme.background);
      const hidden = (color: string, on: string[]) => on.length > 0 && on.every((c) => contrast(color, c) < LOWEST_CONTRAST);
      const found = (blockId: string | null, text: string): UnreadableText => ({ mode, screenId: screen.id, screenName: screen.name, blockId, text });

      const blocks = screen.blocks.flatMap((block) => {
        const card = block.layout?.backgroundColor;
        return textsOf(block)
          .filter(({ color, onCard }) =>
            onCard
              ? hidden(color ?? theme.textPrimary, [card ?? theme.surface])
              : hidden(color ?? screen.inkColor ?? (block.type === 'subtext' ? theme.textSecondary : theme.textPrimary), card ? [card] : behind),
          )
          .slice(0, 1)
          .map(({ text }) => found(block.id, text));
      });
      const cta = screen.ctaStyle;
      const button = !screen.hideCta && hidden(cta?.textColor ?? theme.primaryText, [cta?.backgroundColor ?? theme.primary]);
      return button ? [...blocks, found(null, screen.ctaLabel)] : blocks;
    });
  });
}
