import type {
  BackgroundFill,
  Block,
  ColorMode,
  CtaStyle,
  CtaStyleOverride,
  ElementLayout,
  ElementLayoutOverride,
  Flow,
  Screen,
  ScreenModeOverride,
  Theme,
} from './schema.js';

const DEFAULT_LAYOUT: ElementLayout = {
  horizontalAlign: 'center',
  verticalAlign: 'flow',
  offsetX: 0,
  offsetY: 0,
  widthMode: 'fill',
  paddingX: 0,
  paddingY: 0,
  opacity: 100,
  effect: 'none',
};

const DEFAULT_CTA: CtaStyle = {
  horizontalAlign: 'center',
  offsetX: 0,
  offsetY: 0,
  widthMode: 'fill',
  heightPx: 52,
  opacity: 100,
  effect: 'drop_shadow',
};

const LAYOUT_KEYS: Array<keyof ElementLayout> = [
  'horizontalAlign',
  'verticalAlign',
  'offsetX',
  'offsetY',
  'widthMode',
  'widthPx',
  'heightPx',
  'paddingX',
  'paddingY',
  'opacity',
  'layer',
  'cornerRadius',
  'effect',
  'backgroundColor',
  'borderColor',
  'textColor',
  'accentColor',
  'animation',
];

const NULLABLE_LAYOUT_KEYS = new Set<keyof ElementLayout>([
  'widthPx',
  'heightPx',
  'layer',
  'cornerRadius',
  'backgroundColor',
  'borderColor',
  'textColor',
  'accentColor',
  'animation',
]);

const CTA_KEYS: Array<keyof CtaStyle> = [
  'horizontalAlign',
  'offsetX',
  'offsetY',
  'widthMode',
  'widthPx',
  'heightPx',
  'cornerRadius',
  'opacity',
  'effect',
  'backgroundColor',
  'textColor',
  'textStyle',
  'animation',
];

const NULLABLE_CTA_KEYS = new Set<keyof CtaStyle>([
  'widthPx',
  'cornerRadius',
  'backgroundColor',
  'textColor',
  'textStyle',
  'animation',
]);

const SCREEN_SIMPLE_MODE_KEYS = [
  'showProgress',
  'showBack',
  'skipAllowed',
  'contentAlign',
  'contentGap',
  'ctaLabel',
  'hideCta',
] as const;

function deepEqual(a: unknown, b: unknown): boolean {
  if (Object.is(a, b)) return true;
  if (typeof a !== typeof b || a === null || b === null) return false;
  if (Array.isArray(a) && Array.isArray(b)) {
    if (a.length !== b.length) return false;
    return a.every((item, idx) => deepEqual(item, b[idx]));
  }
  if (typeof a === 'object' && typeof b === 'object' && !Array.isArray(a) && !Array.isArray(b)) {
    const aRec = a as Record<string, unknown>;
    const bRec = b as Record<string, unknown>;
    const aKeys = Object.keys(aRec).filter((k) => aRec[k] !== undefined);
    const bKeys = Object.keys(bRec).filter((k) => bRec[k] !== undefined);
    if (aKeys.length !== bKeys.length) return false;
    return aKeys.every((k) => deepEqual(aRec[k], bRec[k]));
  }
  return false;
}

function parseHexRgb(hex: string): [number, number, number] {
  const clean = hex.replace('#', '').trim();
  const full =
    clean.length === 3
      ? clean
          .split('')
          .map((c) => c + c)
          .join('')
      : clean.slice(0, 6);
  const r = parseInt(full.slice(0, 2), 16);
  const g = parseInt(full.slice(2, 4), 16);
  const b = parseInt(full.slice(4, 6), 16);
  return [
    Number.isFinite(r) ? r : 0,
    Number.isFinite(g) ? g : 0,
    Number.isFinite(b) ? b : 0,
  ];
}

function rgbToHex(r: number, g: number, b: number): string {
  const clamp = (n: number) => Math.max(0, Math.min(255, Math.round(n)));
  return (
    '#' +
    [clamp(r), clamp(g), clamp(b)]
      .map((v) => v.toString(16).padStart(2, '0'))
      .join('')
      .toUpperCase()
  );
}

function mixHex(hexA: string, hexB: string, weightB: number): string {
  const [r1, g1, b1] = parseHexRgb(hexA);
  const [r2, g2, b2] = parseHexRgb(hexB);
  const w = Math.max(0, Math.min(1, weightB));
  return rgbToHex(r1 + (r2 - r1) * w, g1 + (g2 - g1) * w, b1 + (b2 - b1) * w);
}

/**
 * Relative WCAG luminance in [0, 1] for a hex color.
 */
export function getHexLuminance(hex: string): number {
  const [r8, g8, b8] = parseHexRgb(hex);
  const toLinear = (c: number) => {
    const s = c / 255;
    return s <= 0.03928 ? s / 12.92 : Math.pow((s + 0.055) / 1.055, 2.4);
  };
  return 0.2126 * toLinear(r8) + 0.7152 * toLinear(g8) + 0.0722 * toLinear(b8);
}

/**
 * Infers whether a Theme is fundamentally a Light or Dark palette.
 */
export function inferThemeMode(theme: Theme): ColorMode {
  const sampleHex =
    theme.backgroundFill?.kind === 'solid'
      ? theme.backgroundFill.color
      : theme.backgroundFill?.stops[0]?.color ?? theme.background;
  return getHexLuminance(sampleHex) >= 0.42 ? 'light' : 'dark';
}

/**
 * Generates an accessible Light or Dark counterpart theme from a base Theme,
 * preserving brand identity (primary, accent, radius, cardEffect).
 */
export function deriveOppositeTheme(base: Theme, targetMode: ColorMode): Theme {
  if (inferThemeMode(base) === targetMode) {
    return structuredClone(base);
  }

  /** What has nothing to do with light or dark. */
  const letters: Partial<Theme> = {
    ...(base.font && { font: base.font }),
    ...(base.headingFont && { headingFont: base.headingFont }),
    ...(base.bodyFont && { bodyFont: base.bodyFont }),
    ...(base.backStyle && { backStyle: base.backStyle }),
  };
  const primaryLum = getHexLuminance(base.primary);
  const accentLum = getHexLuminance(base.accent);

  if (targetMode === 'light') {
    const needsDarkPrimary = primaryLum > 0.72;
    const primary = needsDarkPrimary ? '#111315' : base.primary;
    const primaryText = needsDarkPrimary ? '#FFFFFF' : base.primaryText;
    const accent = accentLum > 0.56 ? mixHex(base.accent, '#0F172A', 0.34) : base.accent;
    const surfaceActive = mixHex('#FFFFFF', accent, 0.11);

    return {
      background: '#F6F7F6',
      backgroundFill: { kind: 'solid', color: '#F6F7F6' },
      surface: '#FFFFFF',
      surfaceActive,
      border: '#E1E5E3',
      primary,
      primaryText,
      textPrimary: '#111513',
      textSecondary: '#5B645F',
      accent,
      radius: base.radius,
      cardEffect: base.cardEffect === 'glass' ? 'drop_shadow' : base.cardEffect,
      ...letters,
    };
  }

  const needsLightPrimary = primaryLum < 0.08;
  const primary = needsLightPrimary ? '#FFFFFF' : base.primary;
  const primaryText = needsLightPrimary ? '#090909' : base.primaryText;
  const accent = accentLum < 0.2 ? mixHex(base.accent, '#FFFFFF', 0.36) : base.accent;
  const surfaceActive = mixHex('#1B1F1E', accent, 0.22);

  return {
    background: '#111312',
    backgroundFill: { kind: 'solid', color: '#111312' },
    surface: '#1C1F1E',
    surfaceActive,
    border: '#2E3331',
    primary,
    primaryText,
    textPrimary: '#F5F7F6',
    textSecondary: '#9CA6A0',
    accent,
    radius: base.radius,
    cardEffect: base.cardEffect,
    ...letters,
  };
}

/**
 * Resolves the effective Theme for a Flow in Light Mode or Dark Mode.
 */
export function resolveFlowTheme(flow: Flow, mode: ColorMode): Theme {
  const explicit = flow.themes?.[mode];
  if (explicit) return explicit;
  if (inferThemeMode(flow.theme) === mode) return flow.theme;
  return deriveOppositeTheme(flow.theme, mode);
}

/**
 * Updates a Flow's Light or Dark Theme without clobbering the opposite mode.
 * Keeps `flow.theme` synchronized when editing whichever mode matches the legacy base theme.
 */
export function updateFlowThemeForMode(
  flow: Flow,
  mode: ColorMode,
  updater: (current: Theme) => Theme,
): Flow {
  const otherMode: ColorMode = mode === 'dark' ? 'light' : 'dark';
  const currentForMode = resolveFlowTheme(flow, mode);
  const currentForOther = resolveFlowTheme(flow, otherMode);
  const nextForMode = updater(structuredClone(currentForMode));

  const baseMatchesMode = deepEqual(flow.theme, currentForMode);
  const nextThemes = {
    ...(flow.themes ?? {}),
    [otherMode]: flow.themes?.[otherMode] ?? currentForOther,
    [mode]: nextForMode,
  };

  return {
    ...flow,
    theme: baseMatchesMode ? nextForMode : flow.theme,
    themes: nextThemes,
  };
}

/**
 * Resolves a Block's effective values for the given ColorMode.
 */
export function resolveBlockForMode<T extends Block>(block: T, mode: ColorMode): T {
  const override = block.modes?.[mode] as Record<string, unknown> | undefined;
  if (!override) return block;

  const result: Record<string, unknown> = { ...block };

  for (const [key, value] of Object.entries(override)) {
    if (value === undefined) continue;
    if (key === 'layout' && value && typeof value === 'object') {
      const mergedLayout: Record<string, unknown> = {
        ...DEFAULT_LAYOUT,
        ...(block.layout ?? {}),
      };
      for (const [lk, lv] of Object.entries(value as Record<string, unknown>)) {
        if (lv === undefined) continue;
        if (lv === null) {
          delete mergedLayout[lk];
        } else {
          mergedLayout[lk] = lv;
        }
      }
      result.layout = mergedLayout;
    } else if (value === null) {
      delete result[key];
    } else {
      result[key] = value;
    }
  }

  return result as T;
}

/**
 * Resolves a Screen (including all of its blocks) for the given ColorMode.
 */
export function resolveScreenForMode(screen: Screen, mode: ColorMode): Screen {
  const resolvedBlocks = screen.blocks.map((b) => resolveBlockForMode(b, mode));
  const override = screen.modes?.[mode];
  if (!override) {
    return { ...screen, blocks: resolvedBlocks };
  }

  const next: Screen = { ...screen, blocks: resolvedBlocks };

  if (override.showProgress !== undefined) next.showProgress = override.showProgress;
  if (override.showBack !== undefined) next.showBack = override.showBack;
  if (override.skipAllowed !== undefined) next.skipAllowed = override.skipAllowed;
  if (override.contentAlign !== undefined) next.contentAlign = override.contentAlign;
  if (override.contentGap !== undefined) next.contentGap = override.contentGap;
  if (override.ctaLabel !== undefined) next.ctaLabel = override.ctaLabel;
  if (override.hideCta !== undefined) next.hideCta = override.hideCta;

  if (override.backgroundFill !== undefined) {
    if (override.backgroundFill === null) delete next.backgroundFill;
    else next.backgroundFill = override.backgroundFill;
  }

  if (override.backgroundMedia !== undefined) {
    if (override.backgroundMedia === null) delete next.backgroundMedia;
    else next.backgroundMedia = override.backgroundMedia;
  }

  if (override.decor !== undefined) {
    if (override.decor === null) delete next.decor;
    else next.decor = override.decor;
  }

  if (override.inkColor !== undefined) {
    if (override.inkColor === null) delete next.inkColor;
    else next.inkColor = override.inkColor;
  }

  if (override.ctaStyle !== undefined) {
    const mergedCta: Record<string, unknown> = {
      ...DEFAULT_CTA,
      ...(screen.ctaStyle ?? {}),
    };
    for (const [ck, cv] of Object.entries(override.ctaStyle)) {
      if (cv === undefined) continue;
      if (cv === null) {
        delete mergedCta[ck];
      } else {
        mergedCta[ck] = cv;
      }
    }
    next.ctaStyle = mergedCta as CtaStyle;
  }

  return next;
}

/**
 * Resolves an entire Flow (theme + all screens & blocks) for Light Mode or Dark Mode.
 */
export function resolveFlowForMode(flow: Flow, mode: ColorMode): Flow {
  return {
    ...flow,
    theme: resolveFlowTheme(flow, mode),
    screens: flow.screens.map((s) => resolveScreenForMode(s, mode)),
  };
}

function cleanEmptyRecord<T extends Record<string, unknown>>(obj: T): T | undefined {
  const cleaned: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(obj)) {
    if (v !== undefined) cleaned[k] = v;
  }
  return Object.keys(cleaned).length > 0 ? (cleaned as T) : undefined;
}

/**
 * Computes the minimal diff between `prevResolved` and `nextResolved` for a single Block
 * and writes only those changed values into `rawBlock.modes[mode]`.
 */
export function applyBlockDiffToMode<T extends Block>(
  rawBlock: T,
  prevResolved: T,
  nextResolved: T,
  mode: ColorMode,
): T {
  const rawRec = rawBlock as unknown as Record<string, unknown>;
  const prevRec = prevResolved as unknown as Record<string, unknown>;
  const nextRec = nextResolved as unknown as Record<string, unknown>;

  const existingOverride = structuredClone(
    (rawBlock.modes?.[mode] ?? {}) as Record<string, unknown>,
  );

  let changed = false;
  const slotChanged = !deepEqual(prevRec.slot, nextRec.slot);
  // Reviews are made up or real in both modes.
  const sampleChanged = !deepEqual(prevRec.sample, nextRec.sample);

  const allKeys = new Set<string>([
    ...Object.keys(prevRec),
    ...Object.keys(nextRec),
  ]);
  allKeys.delete('id');
  allKeys.delete('type');
  allKeys.delete('modes');
  allKeys.delete('slot');
  allKeys.delete('sample');

  for (const key of allKeys) {
    if (key === 'layout') {
      const prevLayout = { ...DEFAULT_LAYOUT, ...(prevResolved.layout ?? {}) };
      const nextLayout = { ...DEFAULT_LAYOUT, ...(nextResolved.layout ?? {}) };
      const rawLayout = rawBlock.layout;
      const modeLayout: Record<string, unknown> = {
        ...((existingOverride.layout as Record<string, unknown> | undefined) ?? {}),
      };

      let layoutChanged = false;
      for (const lk of LAYOUT_KEYS) {
        const pv = prevLayout[lk];
        const nv = nextLayout[lk];
        if (deepEqual(pv, nv)) continue;
        layoutChanged = true;
        if (nv === undefined && NULLABLE_LAYOUT_KEYS.has(lk)) {
          if (rawLayout?.[lk] !== undefined) {
            modeLayout[lk] = null;
          } else {
            delete modeLayout[lk];
          }
        } else {
          modeLayout[lk] = nv;
        }
      }

      if (layoutChanged) {
        changed = true;
        const cleanedLayout = cleanEmptyRecord(modeLayout);
        if (cleanedLayout) {
          existingOverride.layout = cleanedLayout;
        } else {
          delete existingOverride.layout;
        }
      }
      continue;
    }

    const pv = prevRec[key];
    const nv = nextRec[key];
    if (deepEqual(pv, nv)) continue;

    changed = true;
    if (nv === undefined) {
      if (rawRec[key] !== undefined) {
        existingOverride[key] = null;
      } else {
        delete existingOverride[key];
      }
    } else {
      existingOverride[key] = structuredClone(nv);
    }
  }

  if (!changed && !slotChanged && !sampleChanged) return rawBlock;

  const out = { ...rawBlock } as T & { modes?: unknown };
  if (slotChanged) {
    if (nextResolved.slot === undefined) delete out.slot;
    else out.slot = nextResolved.slot;
  }
  if (sampleChanged) {
    const shared = out as Record<string, unknown>;
    if (nextRec.sample === undefined) delete shared.sample;
    else shared.sample = nextRec.sample;
  }

  if (changed) {
    const cleanedOverride = cleanEmptyRecord(existingOverride);
    const nextModes: Record<string, unknown> = { ...(rawBlock.modes ?? {}) };
    if (cleanedOverride) {
      nextModes[mode] = cleanedOverride;
    } else {
      delete nextModes[mode];
    }

    const cleanedModes = cleanEmptyRecord(nextModes);
    if (cleanedModes) {
      out.modes = cleanedModes;
    } else {
      delete out.modes;
    }
  }
  return out;
}

/**
 * Computes the minimal diff between `prevResolved` and `nextResolved` for a Screen
 * (including any edited child blocks) and stores visual/content edits inside `modes[mode]`,
 * while keeping structural screen fields (name, canvasPos, animation, transitions, block list) shared.
 */
export function applyScreenDiffToMode(
  rawScreen: Screen,
  prevResolved: Screen,
  nextResolved: Screen,
  mode: ColorMode,
): Screen {
  let out: Screen = { ...rawScreen };

  // Structural fields remain shared across Light & Dark modes
  if (prevResolved.name !== nextResolved.name) out.name = nextResolved.name;
  if (!deepEqual(prevResolved.canvasPos, nextResolved.canvasPos)) {
    out.canvasPos = nextResolved.canvasPos;
  }
  if (!deepEqual(prevResolved.animation, nextResolved.animation)) {
    out.animation = nextResolved.animation;
  }
  if (!deepEqual(prevResolved.next, nextResolved.next)) {
    out.next = nextResolved.next;
  }

  // Handle blocks: structural add/delete/reorder vs per-block mode edits
  const sameBlockStructure =
    prevResolved.blocks.length === nextResolved.blocks.length &&
    prevResolved.blocks.every((b, idx) => b.id === nextResolved.blocks[idx]?.id);

  if (!sameBlockStructure) {
    // Structural block mutation (add/remove/reorder/duplicate)
    const rawById = new Map(rawScreen.blocks.map((b) => [b.id, b]));
    out.blocks = nextResolved.blocks.map((nb) => rawById.get(nb.id) ?? nb);
  } else {
    out.blocks = rawScreen.blocks.map((rawBlock, idx) => {
      const pb = prevResolved.blocks[idx]!;
      const nb = nextResolved.blocks[idx]!;
      if (deepEqual(pb, nb)) return rawBlock;
      return applyBlockDiffToMode(rawBlock, pb, nb, mode);
    });
  }

  // Screen-level mode-overridable fields
  const existingOverride: Record<string, unknown> = structuredClone(
    (rawScreen.modes?.[mode] ?? {}) as Record<string, unknown>,
  );
  let overrideChanged = false;

  for (const key of SCREEN_SIMPLE_MODE_KEYS) {
    if (!deepEqual(prevResolved[key], nextResolved[key])) {
      overrideChanged = true;
      existingOverride[key] = nextResolved[key];
    }
  }

  // These can be cleared for one mode, which is saved as null.
  for (const key of ['backgroundFill', 'backgroundMedia', 'decor', 'inkColor'] as const) {
    if (deepEqual(prevResolved[key], nextResolved[key])) continue;
    overrideChanged = true;
    if (nextResolved[key] !== undefined) existingOverride[key] = structuredClone(nextResolved[key]);
    else if (rawScreen[key] !== undefined) existingOverride[key] = null;
    else delete existingOverride[key];
  }

  // ctaStyle (granular per-property diff)
  const prevCta = { ...DEFAULT_CTA, ...(prevResolved.ctaStyle ?? {}) };
  const nextCta = { ...DEFAULT_CTA, ...(nextResolved.ctaStyle ?? {}) };
  const rawCta = rawScreen.ctaStyle;
  const modeCta: Record<string, unknown> = {
    ...((existingOverride.ctaStyle as Record<string, unknown> | undefined) ?? {}),
  };
  let ctaChanged = false;
  for (const ck of CTA_KEYS) {
    const pv = prevCta[ck];
    const nv = nextCta[ck];
    if (deepEqual(pv, nv)) continue;
    ctaChanged = true;
    if (nv === undefined && NULLABLE_CTA_KEYS.has(ck)) {
      if (rawCta?.[ck] !== undefined) {
        modeCta[ck] = null;
      } else {
        delete modeCta[ck];
      }
    } else {
      modeCta[ck] = nv;
    }
  }
  if (ctaChanged) {
    overrideChanged = true;
    const cleanedCta = cleanEmptyRecord(modeCta);
    if (cleanedCta) existingOverride.ctaStyle = cleanedCta;
    else delete existingOverride.ctaStyle;
  }

  if (overrideChanged) {
    const cleanedOverride = cleanEmptyRecord(existingOverride) as ScreenModeOverride | undefined;
    const nextModes: Record<string, unknown> = { ...(rawScreen.modes ?? {}) };
    if (cleanedOverride) nextModes[mode] = cleanedOverride;
    else delete nextModes[mode];

    const cleanedModes = cleanEmptyRecord(nextModes);
    if (cleanedModes) {
      out = { ...out, modes: cleanedModes as Screen['modes'] };
    } else {
      const { modes: _removed, ...rest } = out;
      out = rest;
    }
  }

  return out;
}

/**
 * Lists dotted override keys present on a Block for a specific ColorMode
 * (e.g. ['textColor', 'layout.offsetX', 'media']).
 */
export function getBlockOverrideFields(block: Block, mode: ColorMode): string[] {
  const override = block.modes?.[mode] as Record<string, unknown> | undefined;
  if (!override) return [];
  const keys: string[] = [];
  for (const [k, v] of Object.entries(override)) {
    if (v === undefined) continue;
    if (k === 'layout' && v && typeof v === 'object') {
      for (const [lk, lv] of Object.entries(v as Record<string, unknown>)) {
        if (lv !== undefined) keys.push(`layout.${lk}`);
      }
    } else {
      keys.push(k);
    }
  }
  return keys;
}

/**
 * Lists dotted override keys present at the Screen level for a specific ColorMode
 * (e.g. ['backgroundFill', 'backgroundMedia', 'ctaLabel', 'ctaStyle.backgroundColor']).
 */
export function getScreenOverrideFields(
  screen: Screen,
  mode: ColorMode,
  filter?: 'frame' | 'header' | 'cta' | 'all',
): string[] {
  const override = screen.modes?.[mode] as Record<string, unknown> | undefined;
  if (!override) return [];

  const headerKeys = new Set(['showProgress', 'showBack', 'skipAllowed']);
  const ctaKeys = new Set(['ctaLabel', 'hideCta', 'ctaStyle']);
  const frameKeys = new Set([
    'contentAlign',
    'contentGap',
    'backgroundFill',
    'backgroundMedia',
    'decor',
    'inkColor',
    'showProgress',
    'showBack',
    'skipAllowed',
    'hideCta',
  ]);

  const keys: string[] = [];
  for (const [k, v] of Object.entries(override)) {
    if (v === undefined) continue;
    if (filter === 'header' && !headerKeys.has(k)) continue;
    if (filter === 'cta' && !ctaKeys.has(k)) continue;
    if (filter === 'frame' && !frameKeys.has(k)) continue;

    if (k === 'ctaStyle' && v && typeof v === 'object') {
      for (const [ck, cv] of Object.entries(v as Record<string, unknown>)) {
        if (cv !== undefined) keys.push(`ctaStyle.${ck}`);
      }
    } else {
      keys.push(k);
    }
  }
  return keys;
}

export function hasBlockModeOverrides(block: Block, mode: ColorMode): boolean {
  return getBlockOverrideFields(block, mode).length > 0;
}

export function hasScreenModeOverrides(screen: Screen, mode: ColorMode): boolean {
  if (getScreenOverrideFields(screen, mode, 'all').length > 0) return true;
  return screen.blocks.some((b) => hasBlockModeOverrides(b, mode));
}

/**
 * Clears all or one specific field path (e.g. 'textColor' or 'layout.offsetX')
 * from a Block's Light or Dark mode overrides.
 */
export function clearBlockModeOverride<T extends Block>(
  block: T,
  mode: ColorMode,
  fieldPath?: string,
): T {
  const current = block.modes?.[mode] as Record<string, unknown> | undefined;
  if (!current) return block;

  const nextOverride: Record<string, unknown> = structuredClone(current);
  if (!fieldPath) {
    // Clear entire mode on this block
    const nextModes: Record<string, unknown> = { ...(block.modes ?? {}) };
    delete nextModes[mode];
    const cleanedModes = cleanEmptyRecord(nextModes);
    const out = { ...block } as T & { modes?: unknown };
    if (cleanedModes) out.modes = cleanedModes;
    else delete out.modes;
    return out;
  }

  if (fieldPath.startsWith('layout.')) {
    const subKey = fieldPath.slice('layout.'.length);
    const layoutObj = (nextOverride.layout ?? {}) as Record<string, unknown>;
    delete layoutObj[subKey];
    const cleanedLayout = cleanEmptyRecord(layoutObj);
    if (cleanedLayout) nextOverride.layout = cleanedLayout;
    else delete nextOverride.layout;
  } else {
    delete nextOverride[fieldPath];
  }

  const cleanedOverride = cleanEmptyRecord(nextOverride);
  const nextModes: Record<string, unknown> = { ...(block.modes ?? {}) };
  if (cleanedOverride) nextModes[mode] = cleanedOverride;
  else delete nextModes[mode];

  const cleanedModes = cleanEmptyRecord(nextModes);
  const out = { ...block } as T & { modes?: unknown };
  if (cleanedModes) out.modes = cleanedModes;
  else delete out.modes;
  return out;
}

/**
 * Clears all, a section ('frame' | 'header' | 'cta'), or a specific dotted field path
 * from a Screen's Light or Dark mode overrides.
 */
export function clearScreenModeOverride(
  screen: Screen,
  mode: ColorMode,
  fieldPath?: string,
): Screen {
  const current = screen.modes?.[mode] as Record<string, unknown> | undefined;
  if (!current) return screen;

  const nextOverride: Record<string, unknown> = structuredClone(current);

  if (!fieldPath || fieldPath === 'all') {
    const nextModes: Record<string, unknown> = { ...(screen.modes ?? {}) };
    delete nextModes[mode];
    const cleanedModes = cleanEmptyRecord(nextModes);
    const { modes: _removed, ...rest } = screen;
    return cleanedModes ? { ...rest, modes: cleanedModes as Screen['modes'] } : rest;
  }

  if (fieldPath === 'frame') {
    for (const k of [
      'contentAlign',
      'contentGap',
      'backgroundFill',
      'backgroundMedia',
      'decor',
      'inkColor',
      'showProgress',
      'showBack',
      'skipAllowed',
      'hideCta',
    ]) {
      delete nextOverride[k];
    }
  } else if (fieldPath === 'header') {
    for (const k of ['showProgress', 'showBack', 'skipAllowed']) {
      delete nextOverride[k];
    }
  } else if (fieldPath === 'cta') {
    delete nextOverride.ctaLabel;
    delete nextOverride.ctaStyle;
  } else if (fieldPath.startsWith('ctaStyle.')) {
    const subKey = fieldPath.slice('ctaStyle.'.length);
    const ctaObj = (nextOverride.ctaStyle ?? {}) as Record<string, unknown>;
    delete ctaObj[subKey];
    const cleanedCta = cleanEmptyRecord(ctaObj);
    if (cleanedCta) nextOverride.ctaStyle = cleanedCta;
    else delete nextOverride.ctaStyle;
  } else {
    delete nextOverride[fieldPath];
  }

  const cleanedOverride = cleanEmptyRecord(nextOverride) as ScreenModeOverride | undefined;
  const nextModes: Record<string, unknown> = { ...(screen.modes ?? {}) };
  if (cleanedOverride) nextModes[mode] = cleanedOverride;
  else delete nextModes[mode];

  const cleanedModes = cleanEmptyRecord(nextModes);
  const { modes: _removed, ...rest } = screen;
  return cleanedModes ? { ...rest, modes: cleanedModes as Screen['modes'] } : rest;
}

/**
 * Copies mode overrides on a Block from one ColorMode to the other.
 */
export function copyBlockModeOverrides<T extends Block>(
  block: T,
  fromMode: ColorMode,
  toMode: ColorMode,
): T {
  const src = block.modes?.[fromMode];
  if (!src) return clearBlockModeOverride(block, toMode);
  const nextModes = {
    ...(block.modes ?? {}),
    [toMode]: structuredClone(src),
  };
  return { ...block, modes: nextModes };
}

/**
 * Copies screen-level mode overrides from one ColorMode to the other.
 */
export function copyScreenModeOverrides(
  screen: Screen,
  fromMode: ColorMode,
  toMode: ColorMode,
  scope: 'frame' | 'header' | 'cta' | 'all' = 'all',
): Screen {
  const src = (screen.modes?.[fromMode] ?? {}) as Record<string, unknown>;
  const dest = structuredClone((screen.modes?.[toMode] ?? {}) as Record<string, unknown>);

  const keys =
    scope === 'header'
      ? ['showProgress', 'showBack', 'skipAllowed']
      : scope === 'cta'
        ? ['ctaLabel', 'ctaStyle']
        : scope === 'frame'
          ? [
              'contentAlign',
              'contentGap',
              'backgroundFill',
              'backgroundMedia',
              'decor',
              'inkColor',
              'showProgress',
              'showBack',
              'skipAllowed',
              'hideCta',
            ]
          : [
              'showProgress',
              'showBack',
              'skipAllowed',
              'contentAlign',
              'contentGap',
              'backgroundFill',
              'backgroundMedia',
              'decor',
              'inkColor',
              'ctaLabel',
              'ctaStyle',
              'hideCta',
            ];

  for (const k of keys) {
    if (src[k] !== undefined) dest[k] = structuredClone(src[k]);
    else delete dest[k];
  }

  const cleanedDest = cleanEmptyRecord(dest) as ScreenModeOverride | undefined;
  const nextModes: Record<string, unknown> = { ...(screen.modes ?? {}) };
  if (cleanedDest) nextModes[toMode] = cleanedDest;
  else delete nextModes[toMode];

  const cleanedModes = cleanEmptyRecord(nextModes);
  const { modes: _removed, ...rest } = screen;
  return cleanedModes ? { ...rest, modes: cleanedModes as Screen['modes'] } : rest;
}

/**
 * Helper to convert a solid/linear/radial BackgroundFill into a primary hex fallback
 * (useful for React Native View backgroundColor or swatch display).
 */
export function getBackgroundFillFallbackHex(fill?: BackgroundFill, fallback = '#1E2220'): string {
  if (!fill) return fallback;
  return fill.kind === 'solid' ? fill.color : fill.stops[0]?.color ?? fallback;
}

export type { CtaStyleOverride, ElementLayoutOverride };
