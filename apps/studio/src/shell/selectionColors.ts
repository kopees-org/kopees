import { hasGradient, type Block, type Screen, type Theme } from '@kopees/core';
import type { SelectionTarget } from '../PhonePreview';
import { normalizeHexInput } from './colorMath';

export interface SelectionColorGroup {
  /** Normalized uppercase hex (#RRGGBB or #RRGGBBAA). */
  color: string;
  /** Number of color slots in the current selection using this color. */
  count: number;
  /** Short human labels for where this color is used (e.g. "Heading", "CTA Fill"). */
  labels: string[];
}

function addUsage(map: Map<string, { count: number; labels: Set<string> }>, rawHex: string | undefined, label: string) {
  if (!rawHex) return;
  const norm = normalizeHexInput(rawHex);
  if (!norm) return;
  const entry = map.get(norm) ?? { count: 0, labels: new Set<string>() };
  entry.count += 1;
  entry.labels.add(label);
  map.set(norm, entry);
}

function collectBlockColors(block: Block, theme: Theme, map: Map<string, { count: number; labels: Set<string> }>) {
  const prefix = block.type.replace(/_/g, ' ');
  if (block.layout?.backgroundColor) addUsage(map, block.layout.backgroundColor, `${prefix} fill`);
  if (block.layout?.borderColor) addUsage(map, block.layout.borderColor, `${prefix} border`);
  if (block.layout?.textColor) addUsage(map, block.layout.textColor, `${prefix} text`);
  if (block.layout?.accentColor) addUsage(map, block.layout.accentColor, `${prefix} accent`);

  switch (block.type) {
    case 'heading':
      addUsage(map, block.textColor ?? theme.textPrimary, 'Heading text');
      break;
    case 'subtext':
      addUsage(map, block.textColor ?? theme.textSecondary, 'Subtext');
      break;
    case 'badge':
      addUsage(map, block.textColor ?? theme.accent, 'Badge text');
      addUsage(map, block.bgColor ?? theme.surface, 'Badge fill');
      if (block.borderColor) addUsage(map, block.borderColor, 'Badge border');
      break;
    case 'icon':
      addUsage(
        map,
        block.iconColor ?? (block.variant === 'filled' ? theme.primaryText : theme.textPrimary),
        'Icon',
      );
      addUsage(
        map,
        block.bgColor ?? (block.variant === 'filled' ? theme.primary : theme.surface),
        'Icon fill',
      );
      if (block.borderColor) addUsage(map, block.borderColor, 'Icon border');
      break;
    case 'switch':
      addUsage(map, block.activeTrackColor ?? theme.primary, 'Switch active');
      addUsage(map, block.inactiveTrackColor ?? theme.border, 'Switch track');
      addUsage(map, block.thumbColor ?? theme.primaryText, 'Switch thumb');
      if (block.bgColor) addUsage(map, block.bgColor, 'Switch fill');
      if (block.textColor) addUsage(map, block.textColor, 'Switch text');
      break;
    case 'button':
      addUsage(
        map,
        block.bgColor ?? (block.variant === 'primary' ? theme.primary : theme.surface),
        'Button fill',
      );
      addUsage(
        map,
        block.textColor ?? (block.variant === 'primary' ? theme.primaryText : theme.textPrimary),
        'Button text',
      );
      if (block.borderColor) addUsage(map, block.borderColor, 'Button border');
      break;
    case 'spacer':
      if (block.shape) {
        const { shape } = block;
        const line = shape.kind === 'line' || shape.kind === 'arrow';
        if (shape.gradient && hasGradient(shape)) {
          for (const stop of shape.gradient.kind === 'solid' ? [shape.gradient] : shape.gradient.stops) addUsage(map, stop.color, 'Shape gradient');
        } else if (shape.filled || line) addUsage(map, shape.color ?? theme.accent, 'Shape');
        if (shape.strokeWidth > 0 && !line) addUsage(map, shape.strokeColor ?? shape.color ?? theme.accent, 'Shape outline');
      } else if (block.showDivider) addUsage(map, block.dividerColor ?? theme.border, 'Divider');
      break;
    default:
      break;
  }
}

/**
 * Collects every effective color used in the current selection (frame, CTA, or a single block),
 * grouped by normalized hex so the user can inspect and swap colors in place (Figma-style).
 */
export function collectSelectionColors(
  screen: Screen,
  selection: SelectionTarget,
  theme: Theme,
): SelectionColorGroup[] {
  const map = new Map<string, { count: number; labels: Set<string> }>();

  if (selection.kind === 'block') {
    const block = screen.blocks.find((b) => b.id === selection.blockId);
    if (block) collectBlockColors(block, theme, map);
  } else if (selection.kind === 'cta') {
    addUsage(map, screen.ctaStyle?.backgroundColor ?? theme.primary, 'CTA fill');
    addUsage(map, screen.ctaStyle?.textColor ?? theme.primaryText, 'CTA text');
  } else {
    // Frame (or header): collect screen background, every block, and CTA colors.
    if (screen.backgroundFill) {
      if (screen.backgroundFill.kind === 'solid') {
        addUsage(map, screen.backgroundFill.color, 'Screen background');
      } else {
        for (const stop of screen.backgroundFill.stops) {
          addUsage(map, stop.color, 'Background stop');
        }
      }
    }
    for (const block of screen.blocks) {
      collectBlockColors(block, theme, map);
    }
    if (!screen.hideCta) {
      addUsage(map, screen.ctaStyle?.backgroundColor ?? theme.primary, 'CTA fill');
      addUsage(map, screen.ctaStyle?.textColor ?? theme.primaryText, 'CTA text');
    }
  }

  return Array.from(map.entries()).map(([color, info]) => ({
    color,
    count: info.count,
    labels: Array.from(info.labels),
  }));
}

function sameColor(a: string | undefined, targetNorm: string): boolean {
  if (!a) return false;
  return normalizeHexInput(a) === targetNorm;
}

function replaceBlockColor(block: Block, theme: Theme, oldNorm: string, newHex: string): Block {
  let next = block;
  const patchLayout = () => {
    if (!next.layout) return;
    let changed = false;
    const layout = { ...next.layout };
    for (const key of ['backgroundColor', 'borderColor', 'textColor', 'accentColor'] as const) {
      if (sameColor(layout[key], oldNorm)) {
        layout[key] = newHex;
        changed = true;
      }
    }
    if (changed) next = { ...next, layout };
  };
  patchLayout();

  switch (next.type) {
    case 'heading': {
      const effective = next.textColor ?? theme.textPrimary;
      if (sameColor(effective, oldNorm)) next = { ...next, textColor: newHex };
      break;
    }
    case 'subtext': {
      const effective = next.textColor ?? theme.textSecondary;
      if (sameColor(effective, oldNorm)) next = { ...next, textColor: newHex };
      break;
    }
    case 'badge': {
      let b = next;
      if (sameColor(b.textColor ?? theme.accent, oldNorm)) b = { ...b, textColor: newHex };
      if (sameColor(b.bgColor ?? theme.surface, oldNorm)) b = { ...b, bgColor: newHex };
      if (sameColor(b.borderColor, oldNorm)) b = { ...b, borderColor: newHex };
      next = b;
      break;
    }
    case 'icon': {
      let b = next;
      const effFg = b.iconColor ?? (b.variant === 'filled' ? theme.primaryText : theme.textPrimary);
      const effBg = b.bgColor ?? (b.variant === 'filled' ? theme.primary : theme.surface);
      if (sameColor(effFg, oldNorm)) b = { ...b, iconColor: newHex };
      if (sameColor(effBg, oldNorm)) b = { ...b, bgColor: newHex };
      if (sameColor(b.borderColor, oldNorm)) b = { ...b, borderColor: newHex };
      next = b;
      break;
    }
    case 'switch': {
      let b = next;
      if (sameColor(b.activeTrackColor ?? theme.primary, oldNorm)) b = { ...b, activeTrackColor: newHex };
      if (sameColor(b.inactiveTrackColor ?? theme.border, oldNorm)) b = { ...b, inactiveTrackColor: newHex };
      if (sameColor(b.thumbColor ?? theme.primaryText, oldNorm)) b = { ...b, thumbColor: newHex };
      if (sameColor(b.bgColor, oldNorm)) b = { ...b, bgColor: newHex };
      if (sameColor(b.textColor, oldNorm)) b = { ...b, textColor: newHex };
      next = b;
      break;
    }
    case 'button': {
      let b = next;
      const effBg = b.bgColor ?? (b.variant === 'primary' ? theme.primary : theme.surface);
      const effFg = b.textColor ?? (b.variant === 'primary' ? theme.primaryText : theme.textPrimary);
      if (sameColor(effBg, oldNorm)) b = { ...b, bgColor: newHex };
      if (sameColor(effFg, oldNorm)) b = { ...b, textColor: newHex };
      if (sameColor(b.borderColor, oldNorm)) b = { ...b, borderColor: newHex };
      next = b;
      break;
    }
    case 'spacer': {
      if (next.shape) {
        let shape = next.shape;
        if (sameColor(shape.color ?? theme.accent, oldNorm)) {
          // The outline follows the color until it has its own.
          shape = { ...shape, color: newHex };
        }
        if (sameColor(shape.strokeColor, oldNorm)) shape = { ...shape, strokeColor: newHex };
        const { gradient } = shape;
        if (gradient?.kind === 'solid' && sameColor(gradient.color, oldNorm)) shape = { ...shape, gradient: { ...gradient, color: newHex } };
        else if (gradient && gradient.kind !== 'solid') {
          shape = { ...shape, gradient: { ...gradient, stops: gradient.stops.map((stop) => (sameColor(stop.color, oldNorm) ? { ...stop, color: newHex } : stop)) } };
        }
        next = { ...next, shape };
      } else if (next.showDivider && sameColor(next.dividerColor ?? theme.border, oldNorm)) {
        next = { ...next, dividerColor: newHex };
      }
      break;
    }
    default:
      break;
  }
  return next;
}

/**
 * Replaces every matching occurrence of `oldColor` inside the active selection with `newColor`.
 * Operates on a single resolved Screen (caller applies mode diffing via `onUpdateScreen`).
 */
export function replaceSelectionColor(
  screen: Screen,
  selection: SelectionTarget,
  theme: Theme,
  oldColor: string,
  newColor: string,
): Screen {
  const oldNorm = normalizeHexInput(oldColor);
  const newNorm = normalizeHexInput(newColor);
  if (!oldNorm || !newNorm || oldNorm === newNorm) return screen;

  const replaceCta = (s: Screen): Screen => {
    const effBg = s.ctaStyle?.backgroundColor ?? theme.primary;
    const effFg = s.ctaStyle?.textColor ?? theme.primaryText;
    const patchBg = sameColor(effBg, oldNorm);
    const patchFg = sameColor(effFg, oldNorm);
    if (!patchBg && !patchFg) return s;
    const baseCta = s.ctaStyle ?? {
      horizontalAlign: 'center' as const,
      offsetX: 0,
      offsetY: 0,
      widthMode: 'fill' as const,
      heightPx: 52,
      opacity: 100,
      effect: 'drop_shadow' as const,
    };
    return {
      ...s,
      ctaStyle: {
        ...baseCta,
        ...(patchBg ? { backgroundColor: newNorm } : {}),
        ...(patchFg ? { textColor: newNorm } : {}),
      },
    };
  };

  if (selection.kind === 'block') {
    return {
      ...screen,
      blocks: screen.blocks.map((b) =>
        b.id === selection.blockId ? replaceBlockColor(b, theme, oldNorm, newNorm) : b,
      ),
    };
  }

  if (selection.kind === 'cta') {
    return replaceCta(screen);
  }

  // Frame (or header): replace across screen background fill, all blocks, and CTA.
  let next: Screen = {
    ...screen,
    blocks: screen.blocks.map((b) => replaceBlockColor(b, theme, oldNorm, newNorm)),
  };
  if (next.backgroundFill) {
    if (next.backgroundFill.kind === 'solid' && sameColor(next.backgroundFill.color, oldNorm)) {
      next = { ...next, backgroundFill: { kind: 'solid', color: newNorm } };
    } else if (next.backgroundFill.kind !== 'solid') {
      const stopRgb = newNorm.slice(0, 7);
      const changedStop = next.backgroundFill.stops.some((st) => sameColor(st.color, oldNorm));
      if (changedStop) {
        next = {
          ...next,
          backgroundFill: {
            ...next.backgroundFill,
            stops: next.backgroundFill.stops.map((st) =>
              sameColor(st.color, oldNorm) ? { ...st, color: stopRgb } : st,
            ),
          },
        };
      }
    }
  }
  if (!next.hideCta) {
    next = replaceCta(next);
  }
  return next;
}
