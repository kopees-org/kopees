import React, { useEffect, useState } from 'react';
import { InteractionFields } from './InteractionFields';
import { ColorPickerTrigger, FillPickerTrigger } from './shell/ColorPicker';
import type { SavedColorStyle } from './shell/colorMath';
import { selectionMatchesTarget, type DragPositionBus } from './shell/dragSnap';
import { FigSection } from './shell/FigSection';
import { ShapeFields } from './ShapeFields';
import { SizeInput, TextStyleFields } from './TextStyleFields';
import { FontPicker } from './FontPicker';
import { kindOf } from './flowFonts';
import { LAYER_MOVES, layerRoom, type LayerMove } from './shell/layerOrder';
import { shapeLabel } from './shell/shapeTools';
import { formatShortcut } from './shell/shortcuts';
import { BlockLookFields, DecorFields, LookColors } from './LookFields';
import { collectColorAssets } from './shell/flowAssets';
import { collectSelectionColors, replaceSelectionColor } from './shell/selectionColors';
import {
  COMPLETE_TARGET,
  ELEMENT_OFFSET_X_LIMIT,
  ELEMENT_OFFSET_Y_LIMIT,
  bodyFont,
  fontsUsed,
  getBlockOverrideFields,
  getScreenOverrideFields,
  headingFont,
  withHeadingFont,
  resolveFlowTheme,
  resolveScreenForMode,
  type BackgroundFill,
  type BackStyle,
  type Block,
  type BlockSlot,
  type ColorMode,
  type CtaStyle,
  type EffectKind,
  type ElementAction,
  type ElementAnimation,
  type ElementAnimationEasing,
  type ElementEntranceAnimation,
  type ElementLayout,
  type ElementLoopAnimation,
  type ElementTapEffect,
  type Flow,
  type FontWeight,
  type GradientStop,
  type Screen,
  type SwitchAction,
  type Theme,
  type TransitionRule,
  type VectorIconName,
} from '@kopees/core';
import { getBlockDisplayName, type ElementPlacementPreset } from './elementCatalog';
import { VECTOR_ICON_CATALOG, VectorIcon } from './VectorIcons';
import {
  IconAlignBottom,
  IconAlignCenterH,
  IconAlignCenterV,
  IconAlignLeft,
  IconAlignRight,
  IconAlignTop,
  IconCheck,
  IconChevronDown,
  IconChevronUp,
  IconCopy,
  IconLayer,
  IconMoon,
  IconPlay,
  IconPlus,
  IconRotate,
  IconSun,
  IconTrash,
} from './icons';
import { PUBLIC_API_URL } from './apiConfig';
import { MediaPicker } from './MediaPicker';
import {
  buildThemeBackground,
  type SelectionTarget,
} from './PhonePreview';

export type InspectorTab = 'design' | 'prototype' | 'theme' | 'code';
export type EditModeScope = 'both' | ColorMode;

interface InspectorProps {
  flow: Flow;
  screen: Screen;
  tab: InspectorTab;
  selection: SelectionTarget;
  colorMode: ColorMode;
  editModeScope: EditModeScope;
  onChangeColorMode: (mode: ColorMode) => void;
  onChangeEditModeScope: (scope: EditModeScope) => void;
  onSelectTarget: (target: SelectionTarget) => void;
  onChangeTab: (tab: InspectorTab) => void;
  onUpdateScreen: (updater: (s: Screen) => Screen) => void;
  onResetModeOverrides: (target: SelectionTarget, mode: ColorMode, fieldPath?: string) => void;
  onCopyModeOverrides: (target: SelectionTarget, fromMode: ColorMode, toMode: ColorMode) => void;
  onUpdateTheme: (updater: (t: Theme) => Theme) => void;
  onAutoDeriveOppositeTheme: (targetMode: ColorMode) => void;
  onMoveBlock: (blockId: string, dir: -1 | 1) => void;
  onMoveLayer?: (blockId: string, move: LayerMove) => void;
  onDuplicateBlock: (blockId: string) => void;
  onDeleteBlock: (blockId: string) => void;
  onOpenAddElement: (placement?: ElementPlacementPreset) => void;
  onReplayAnimations?: () => void;
  /** Plays one of the screen's interactions on the phone. */
  onPlayInteraction?: (id: string) => void;
  /** The Agent tab, first in the strip. Absent when the server has no AI key configured. */
  agentTab?: { active: boolean; onSelect: () => void; panel: React.ReactNode };
  /** Saved color styles shared between Color Picker v2 and the Assets tab. */
  savedColorStyles?: SavedColorStyle[];
  onSaveColorStyle?: (name: string, color: string) => void;
  onDeleteColorStyle?: (id: string) => void;
  /** Lightweight 60fps drag coordinate bus so X/Y inputs stay live during drag without re-rendering the editor. */
  dragPositionBus?: DragPositionBus;
}

/**
 * Isolated leaf inputs subscribed to the drag bus so dragging an element on
 * the phone updates X and Y live in the Style panel without re-rendering Inspector.
 */
function LiveOffsetFields({
  bus,
  screenId,
  selection,
  offsetX,
  offsetY,
  xTag,
  yTag,
  onChangeX,
  onChangeY,
}: {
  bus?: DragPositionBus;
  screenId: string;
  selection: SelectionTarget;
  offsetX: number;
  offsetY: number;
  xTag: React.ReactNode;
  yTag: React.ReactNode;
  onChangeX: (v: number) => void;
  onChangeY: (v: number) => void;
}) {
  const [live, setLive] = useState<{ x: number; y: number } | null>(null);

  useEffect(() => {
    if (!bus) return;
    const sync = (pos: ReturnType<DragPositionBus['getSnapshot']>) => {
      if (pos && pos.screenId === screenId && selectionMatchesTarget(selection, pos.target)) {
        setLive({ x: pos.offsetX, y: pos.offsetY });
      } else {
        setLive(null);
      }
    };
    sync(bus.getSnapshot());
    return bus.subscribe(sync);
  }, [bus, screenId, selection]);

  const displayX = live ? live.x : offsetX;
  const displayY = live ? live.y : offsetY;

  return (
    <div className="fig-grid-2">
      <label className="fig-num-input">
        <span>X {xTag}</span>
        <input
          aria-label="Horizontal offset X"
          type="number"
          min={-ELEMENT_OFFSET_X_LIMIT}
          max={ELEMENT_OFFSET_X_LIMIT}
          value={displayX}
          onChange={(e) => {
            const v = Math.max(
              -ELEMENT_OFFSET_X_LIMIT,
              Math.min(ELEMENT_OFFSET_X_LIMIT, Number(e.target.value) || 0),
            );
            onChangeX(v);
          }}
        />
      </label>
      <label className="fig-num-input">
        <span>Y {yTag}</span>
        <input
          aria-label="Vertical offset Y"
          type="number"
          min={-ELEMENT_OFFSET_Y_LIMIT}
          max={ELEMENT_OFFSET_Y_LIMIT}
          value={displayY}
          onChange={(e) => {
            const v = Math.max(
              -ELEMENT_OFFSET_Y_LIMIT,
              Math.min(ELEMENT_OFFSET_Y_LIMIT, Number(e.target.value) || 0),
            );
            onChangeY(v);
          }}
        />
      </label>
    </div>
  );
}

const DEFAULT_ELEMENT_ANIMATION: ElementAnimation = {
  entrance: 'none',
  durationMs: 380,
  delayMs: 0,
  easing: 'ease_out',
  loop: 'none',
  tapEffect: 'none',
};

const INTERACTIVE_MOTION_TYPES = new Set<Block['type']>([
  'button',
  'icon',
  'switch',
  'permission',
  'quiz_single',
  'quiz_multi',
]);

interface MotionPresetDef {
  id: string;
  label: string;
  animation: ElementAnimation;
}

function getRelevantMotionPresets(
  selection: SelectionTarget,
  block: Block | null,
): MotionPresetDef[] {
  if (selection.kind === 'cta' || (block && (block.type === 'button' || block.type === 'icon' || block.type === 'switch' || block.type === 'permission'))) {
    return [
      {
        id: 'pop_press',
        label: 'Spring Pop',
        animation: { entrance: 'pop', durationMs: 420, delayMs: 120, easing: 'spring', loop: 'none', tapEffect: 'bounce' },
      },
      {
        id: 'slide_press',
        label: 'Slide Up',
        animation: { entrance: 'slide_up', durationMs: 360, delayMs: 80, easing: 'ease_out', loop: 'none', tapEffect: 'scale' },
      },
      {
        id: 'pulse_cta',
        label: 'Soft Pulse',
        animation: { entrance: 'fade', durationMs: 360, delayMs: 120, easing: 'ease_out', loop: 'pulse', tapEffect: 'glow' },
      },
      {
        id: 'none',
        label: 'None',
        animation: DEFAULT_ELEMENT_ANIMATION,
      },
    ];
  }
  if (block && (block.type === 'media' || block.type === 'hero' || block.type === 'media_showcase')) {
    return [
      {
        id: 'pop_float',
        label: 'Pop + Float',
        animation: { entrance: 'pop', durationMs: 480, delayMs: 40, easing: 'spring', loop: 'float', tapEffect: 'none' },
      },
      {
        id: 'blur_reveal',
        label: 'Blur Reveal',
        animation: { entrance: 'blur_in', durationMs: 520, delayMs: 40, easing: 'ease_out', loop: 'none', tapEffect: 'none' },
      },
      {
        id: 'scale_in',
        label: 'Scale In',
        animation: { entrance: 'scale_in', durationMs: 420, delayMs: 40, easing: 'ease_out', loop: 'none', tapEffect: 'none' },
      },
      {
        id: 'none',
        label: 'None',
        animation: DEFAULT_ELEMENT_ANIMATION,
      },
    ];
  }
  if (block && (block.type === 'heading' || block.type === 'subtext' || block.type === 'badge')) {
    return [
      {
        id: 'fade_up',
        label: 'Fade Up',
        animation: { entrance: 'slide_up', durationMs: 380, delayMs: 60, easing: 'ease_out', loop: 'none', tapEffect: 'none' },
      },
      {
        id: 'blur_in',
        label: 'Blur Reveal',
        animation: { entrance: 'blur_in', durationMs: 440, delayMs: 60, easing: 'ease_out', loop: 'none', tapEffect: 'none' },
      },
      {
        id: 'slide_down',
        label: 'Drop In',
        animation: { entrance: 'slide_down', durationMs: 340, delayMs: 0, easing: 'spring', loop: 'none', tapEffect: 'none' },
      },
      {
        id: 'none',
        label: 'None',
        animation: DEFAULT_ELEMENT_ANIMATION,
      },
    ];
  }
  return [
    {
      id: 'stagger_up',
      label: 'Slide Up',
      animation: { entrance: 'slide_up', durationMs: 380, delayMs: 100, easing: 'ease_out', loop: 'none', tapEffect: 'scale' },
    },
    {
      id: 'scale_in',
      label: 'Scale In',
      animation: { entrance: 'scale_in', durationMs: 360, delayMs: 80, easing: 'spring', loop: 'none', tapEffect: 'none' },
    },
    {
      id: 'fade',
      label: 'Smooth Fade',
      animation: { entrance: 'fade', durationMs: 340, delayMs: 60, easing: 'ease_out', loop: 'none', tapEffect: 'none' },
    },
    {
      id: 'none',
      label: 'None',
      animation: DEFAULT_ELEMENT_ANIMATION,
    },
  ];
}

function summarizeElementAnimation(anim?: ElementAnimation): string {
  if (!anim) return 'None';
  const parts: string[] = [];
  if (anim.entrance !== 'none') {
    parts.push(anim.entrance.replace('_', ' '));
  }
  if (anim.delayMs > 0 && anim.entrance !== 'none') {
    parts.push(`+${anim.delayMs}ms`);
  }
  if (anim.loop !== 'none') {
    parts.push(anim.loop);
  }
  if (anim.tapEffect !== 'none') {
    parts.push(`tap:${anim.tapEffect}`);
  }
  return parts.length > 0 ? parts.join(' · ') : 'None';
}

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

const THEME_PRESETS: Array<{ name: string; modeHint: ColorMode; theme: Theme }> = [
  {
    name: 'Midnight',
    modeHint: 'dark',
    theme: {
      background: '#090909',
      backgroundFill: { kind: 'solid', color: '#090909' },
      surface: '#141414',
      surfaceActive: '#1C1C1C',
      border: '#262626',
      primary: '#FFFFFF',
      primaryText: '#000000',
      textPrimary: '#FFFFFF',
      textSecondary: '#999999',
      accent: '#0099FF',
      radius: 20,
      cardEffect: 'none',
    },
  },
  {
    name: 'Clear Light',
    modeHint: 'light',
    theme: {
      background: '#FFFFFF',
      backgroundFill: { kind: 'solid', color: '#FFFFFF' },
      surface: '#F6F6F7',
      surfaceActive: '#EBF5FF',
      border: '#E4E4E7',
      primary: '#090909',
      primaryText: '#FFFFFF',
      textPrimary: '#090909',
      textSecondary: '#666666',
      accent: '#0080D6',
      radius: 20,
      cardEffect: 'none',
    },
  },
  {
    name: 'Spotlight',
    modeHint: 'dark',
    theme: {
      background: '#090909',
      backgroundFill: {
        kind: 'radial',
        stops: [
          { id: 's1', color: '#6A4CF5', position: 0, opacity: 78 },
          { id: 's2', color: '#D44DF0', position: 38, opacity: 32 },
          { id: 's3', color: '#090909', position: 82, opacity: 100 },
        ],
      },
      surface: '#141414',
      surfaceActive: '#1C1C1C',
      border: '#262626',
      primary: '#FFFFFF',
      primaryText: '#000000',
      textPrimary: '#FFFFFF',
      textSecondary: '#999999',
      accent: '#0099FF',
      radius: 20,
      cardEffect: 'glass',
    },
  },
  {
    name: 'Soft Daylight',
    modeHint: 'light',
    theme: {
      background: '#F6F7F6',
      backgroundFill: {
        kind: 'linear',
        angle: 180,
        stops: [
          { id: 's1', color: '#FFFFFF', position: 0, opacity: 100 },
          { id: 's2', color: '#EEF2EF', position: 100, opacity: 100 },
        ],
      },
      surface: '#FFFFFF',
      surfaceActive: '#E6F2EB',
      border: '#DCE2DE',
      primary: '#236640',
      primaryText: '#FFFFFF',
      textPrimary: '#1A1F1C',
      textSecondary: '#5A635E',
      accent: '#2E7D4F',
      radius: 14,
      cardEffect: 'drop_shadow',
    },
  },
  {
    name: 'Forest Slate',
    modeHint: 'dark',
    theme: {
      background: '#1E2220',
      backgroundFill: {
        kind: 'linear',
        angle: 165,
        stops: [
          { id: 's1', color: '#1F2924', position: 0, opacity: 100 },
          { id: 's2', color: '#1B1D1C', position: 60, opacity: 100 },
          { id: 's3', color: '#171918', position: 100, opacity: 100 },
        ],
      },
      surface: '#2A2E2C',
      surfaceActive: '#23382C',
      border: '#3C423F',
      primary: '#2E7D4F',
      primaryText: '#FFFFFF',
      textPrimary: '#F5F7F6',
      textSecondary: '#A8B1AC',
      accent: '#54C07F',
      radius: 14,
      cardEffect: 'none',
    },
  },
  {
    name: 'Warm Ivory',
    modeHint: 'light',
    theme: {
      background: '#FFFBF5',
      backgroundFill: {
        kind: 'linear',
        angle: 180,
        stops: [
          { id: 's1', color: '#FFFDF9', position: 0, opacity: 100 },
          { id: 's2', color: '#F7EFE4', position: 100, opacity: 100 },
        ],
      },
      surface: '#FFFFFF',
      surfaceActive: '#FEF3E2',
      border: '#EAE0D2',
      primary: '#D97706',
      primaryText: '#FFFFFF',
      textPrimary: '#1C1917',
      textSecondary: '#78716C',
      accent: '#B45309',
      radius: 16,
      cardEffect: 'drop_shadow',
    },
  },
  {
    name: 'Graphite Studio',
    modeHint: 'dark',
    theme: {
      background: '#222224',
      backgroundFill: { kind: 'solid', color: '#222224' },
      surface: '#2E2E31',
      surfaceActive: '#25382E',
      border: '#414146',
      primary: '#2E7D4F',
      primaryText: '#FFFFFF',
      textPrimary: '#FAFAFA',
      textSecondary: '#B3B3B8',
      accent: '#4CAF73',
      radius: 12,
      cardEffect: 'none',
    },
  },
  {
    name: 'Emerald Aurora',
    modeHint: 'dark',
    theme: {
      background: '#12211A',
      backgroundFill: {
        kind: 'radial',
        stops: [
          { id: 's1', color: '#23573B', position: 0, opacity: 100 },
          { id: 's2', color: '#14241C', position: 60, opacity: 100 },
          { id: 's3', color: '#111614', position: 100, opacity: 100 },
        ],
      },
      surface: '#1C2E25',
      surfaceActive: '#244535',
      border: '#2E473B',
      primary: '#34A863',
      primaryText: '#071F11',
      textPrimary: '#F3FAF6',
      textSecondary: '#9DB8AA',
      accent: '#6EE7A0',
      radius: 18,
      cardEffect: 'glass',
    },
  },
];

const ELEMENT_ACTION_OPTIONS: Array<{ value: ElementAction; label: string }> = [
  { value: 'toggle_theme', label: 'Toggle Light / Dark Mode' },
  { value: 'set_light_mode', label: 'Switch to Light Mode' },
  { value: 'set_dark_mode', label: 'Switch to Dark Mode' },
  { value: 'next', label: 'Next Screen' },
  { value: 'skip', label: 'Skip Screen' },
  { value: 'back', label: 'Go Back' },
  { value: 'complete', label: 'Finish flow' },
  { value: 'permission', label: 'OS Permission' },
  { value: 'open_url', label: 'Open URL' },
  { value: 'none', label: 'Decorative (No Action)' },
];

const COMPOUND_COLOR_TYPES = new Set<Block['type']>([
  'quiz_single',
  'quiz_multi',
  'text_input',
  'social_proof',
  'loader',
  'permission',
  'feature_list',
  'media_showcase',
  'comparison',
  'paywall_handoff',
  'hero',
  'custom',
]);

export function Inspector({
  flow,
  screen: rawScreen,
  tab,
  selection,
  colorMode,
  editModeScope,
  onChangeColorMode,
  onChangeEditModeScope,
  onSelectTarget,
  onChangeTab,
  onUpdateScreen,
  onResetModeOverrides,
  onCopyModeOverrides,
  onUpdateTheme,
  onAutoDeriveOppositeTheme,
  onMoveBlock,
  onMoveLayer,
  onDuplicateBlock,
  onDeleteBlock,
  onOpenAddElement,
  onReplayAnimations,
  onPlayInteraction,
  agentTab,
  savedColorStyles = [],
  onSaveColorStyle,
  onDeleteColorStyle,
  dragPositionBus,
}: InspectorProps) {
  const [copiedKey, setCopiedKey] = useState<'json' | 'sdk' | null>(null);

  const activeTheme = resolveFlowTheme(
    flow,
    editModeScope === 'both' ? colorMode : editModeScope,
  );
  const themeTabTheme = resolveFlowTheme(flow, colorMode);
  const activeFlowColors = collectColorAssets(activeTheme);
  const themeFlowColors = collectColorAssets(themeTabTheme);

  // Display resolved mode values when editing Light/Dark, or shared base values when editing Both
  const screen =
    editModeScope === 'both' ? rawScreen : resolveScreenForMode(rawScreen, editModeScope);
  const selectionColors = collectSelectionColors(screen, selection, activeTheme);

  const rawSelectedBlock =
    selection.kind === 'block'
      ? rawScreen.blocks.find((b) => b.id === selection.blockId) ?? null
      : null;

  const selectedBlock =
    selection.kind === 'block'
      ? screen.blocks.find((b) => b.id === selection.blockId) ?? null
      : null;

  const selectedBlockIdx = selectedBlock
    ? screen.blocks.findIndex((b) => b.id === selectedBlock.id)
    : -1;

  // Compute per-mode override field keys for the active selection target
  const lightOverrideKeys =
    selection.kind === 'block' && rawSelectedBlock
      ? getBlockOverrideFields(rawSelectedBlock, 'light')
      : getScreenOverrideFields(
          rawScreen,
          'light',
          selection.kind === 'header' ? 'header' : selection.kind === 'cta' ? 'cta' : 'frame',
        );

  const darkOverrideKeys =
    selection.kind === 'block' && rawSelectedBlock
      ? getBlockOverrideFields(rawSelectedBlock, 'dark')
      : getScreenOverrideFields(
          rawScreen,
          'dark',
          selection.kind === 'header' ? 'header' : selection.kind === 'cta' ? 'cta' : 'frame',
        );

  const lightOverrideSet = new Set(lightOverrideKeys);
  const darkOverrideSet = new Set(darkOverrideKeys);
  const activeOverrideKeys =
    editModeScope === 'light'
      ? lightOverrideKeys
      : editModeScope === 'dark'
        ? darkOverrideKeys
        : [];
  const activeOverrideSet = new Set(activeOverrideKeys);
  const otherMode: ColorMode | null =
    editModeScope === 'light' ? 'dark' : editModeScope === 'dark' ? 'light' : null;
  const otherOverrideCount =
    otherMode === 'light'
      ? lightOverrideKeys.length
      : otherMode === 'dark'
        ? darkOverrideKeys.length
        : 0;

  const renderModeTag = (fieldKey: string) => {
    if (editModeScope === 'light' || editModeScope === 'dark') {
      if (!activeOverrideSet.has(fieldKey)) return null;
      return (
        <span className="mode-field-pill">
          <span className={`mode-dot ${editModeScope}`} aria-hidden="true" />
          <button
            type="button"
            className="mode-reset-link"
            aria-label={`Reset ${editModeScope} mode override`}
            title={`Reset ${editModeScope === 'light' ? 'Light' : 'Dark'} Mode override back to Both`}
            onClick={(e) => {
              e.preventDefault();
              e.stopPropagation();
              onResetModeOverrides(selection, editModeScope, fieldKey);
            }}
          >
            ↺
          </button>
        </span>
      );
    }

    const hasL = lightOverrideSet.has(fieldKey);
    const hasD = darkOverrideSet.has(fieldKey);
    if (!hasL && !hasD) return null;

    return (
      <span className="mode-field-pills">
        {hasL && (
          <button
            type="button"
            className="mode-jump-pill light"
            title="Customized in Light Mode — click to edit Light Mode"
            onClick={(e) => {
              e.preventDefault();
              e.stopPropagation();
              onChangeEditModeScope('light');
            }}
          >
            ☀
          </button>
        )}
        {hasD && (
          <button
            type="button"
            className="mode-jump-pill dark"
            title="Customized in Dark Mode — click to edit Dark Mode"
            onClick={(e) => {
              e.preventDefault();
              e.stopPropagation();
              onChangeEditModeScope('dark');
            }}
          >
            ☾
          </button>
        )}
      </span>
    );
  };

  const selectedShape = selectedBlock?.type === 'spacer' ? selectedBlock.shape : undefined;

  const updateSelectedBlock = (updater: (b: Block) => Block) => {
    if (!selectedBlock) return;
    onUpdateScreen((prev) => ({
      ...prev,
      blocks: prev.blocks.map((b) => (b.id === selectedBlock.id ? updater(b) : b)),
    }));
  };

  const updateSelectedBlockLayout = (updater: (l: ElementLayout) => ElementLayout) => {
    updateSelectedBlock((b) => ({
      ...b,
      layout: updater(b.layout ?? DEFAULT_LAYOUT),
    }));
  };

  const updateCtaStyle = (updater: (c: CtaStyle) => CtaStyle) => {
    onUpdateScreen((s) => ({
      ...s,
      ctaStyle: updater(s.ctaStyle ?? DEFAULT_CTA),
    }));
  };

  const copyText = async (text: string, key: 'json' | 'sdk') => {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedKey(key);
      setTimeout(() => setCopiedKey(null), 1800);
    } catch {
      // Clipboard unavailable
    }
  };

  const textFonts = {
    files: flow.fonts,
    inFlow: [...new Set([...fontsUsed(flow).map((f) => f.family), ...(flow.fonts ?? []).map((f) => f.family)])].sort(),
  };
  const activeLayout = selectedBlock?.layout ?? DEFAULT_LAYOUT;
  const activeCta = screen.ctaStyle ?? DEFAULT_CTA;

  const bgFill: BackgroundFill = themeTabTheme.backgroundFill ?? {
    kind: 'solid',
    color: themeTabTheme.background,
  };

  const setBgFill = (next: BackgroundFill) => {
    onUpdateTheme((t) => ({
      ...t,
      background: next.kind === 'solid' ? next.color : next.stops[0]?.color ?? t.background,
      backgroundFill: next,
    }));
  };

  const sdkSnippet = `import { OnboardingFlow } from '@kopees/react-native';
import fallbackFlow from './onboarding.fallback.json';
import * as Font from 'expo-font';

export function OnboardingScreen({ onFinished }: { onFinished: () => void }) {
  return (
    <OnboardingFlow
      apiUrl="${PUBLIC_API_URL}"
      placement="${flow.placement}"
      userId={currentUser.id}
      fallback={fallbackFlow}
      colorScheme="system" // 'light' | 'dark' | 'system'
      nextImageBaseUrl="https://your-app.vercel.app"
      assetResolver={{
        'assets/onboarding/hero.png': require('./assets/onboarding/hero.png'),
        'assets/lottie/confetti.json': require('./assets/lottie/confetti.json'),
      }}
      renderLottie={({ source, loop, speed, height }) => (
        <LottieView source={source} autoPlay loop={loop} speed={speed} style={{ height }} />
      )}
      loadFont={(name, url) => Font.loadAsync({ [name]: url })}
      renderVideo={(video) => <YourVideoPlayer {...video} />} // muted; call video.onReady() on the first frame
      onComplete={() => onFinished()}
    />
  );
}`;

  const currentHAlign = (() => {
    if (selection.kind === 'cta') return activeCta.horizontalAlign;
    if (selectedBlock && 'align' in selectedBlock && selectedBlock.align) return selectedBlock.align;
    return activeLayout.horizontalAlign;
  })();

  const applyHorizontalAlign = (align: 'left' | 'center' | 'right') => {
    if (selection.kind === 'cta') {
      updateCtaStyle((c) => ({ ...c, horizontalAlign: align }));
      return;
    }
    if (!selectedBlock) return;
    updateSelectedBlock((b) => {
      const nextLayout = { ...(b.layout ?? DEFAULT_LAYOUT), horizontalAlign: align };
      if (
        b.type === 'heading' ||
        b.type === 'subtext' ||
        b.type === 'badge' ||
        b.type === 'media' ||
        b.type === 'icon' ||
        b.type === 'switch' ||
        b.type === 'button' ||
        b.type === 'hero'
      ) {
        return { ...b, align, layout: nextLayout };
      }
      return { ...b, layout: nextLayout };
    });
  };

  const selectedBlockSlot: BlockSlot = selectedBlock?.slot ?? 'body';

  const applyBlockSlot = (nextSlot: BlockSlot) => {
    if (!selectedBlock) return;
    updateSelectedBlock((b) => {
      const prevSlot: BlockSlot = b.slot ?? 'body';
      const baseLayout = b.layout ?? DEFAULT_LAYOUT;
      if (nextSlot === 'header') {
        const align = ('align' in b && b.align) ? b.align : 'right';
        const headerLayout: ElementLayout = {
          ...baseLayout,
          verticalAlign: 'flow',
          widthMode: 'hug',
          horizontalAlign: align,
        };
        if (b.type === 'switch') {
          return { ...b, slot: 'header', compact: true, align, layout: headerLayout };
        }
        if (b.type === 'button') {
          return { ...b, slot: 'header', size: 'sm', align, layout: headerLayout };
        }
        if (b.type === 'icon') {
          return {
            ...b,
            slot: 'header',
            containerSize: Math.min(b.containerSize, 36),
            align,
            layout: headerLayout,
          };
        }
        return { ...b, slot: 'header', layout: headerLayout };
      }

      if (nextSlot === 'footer') {
        const footerLayout: ElementLayout = {
          ...baseLayout,
          verticalAlign: 'flow',
          widthMode: b.type === 'icon' ? 'hug' : prevSlot === 'header' ? 'fill' : baseLayout.widthMode,
        };
        if (b.type === 'switch' && prevSlot === 'header') {
          return { ...b, slot: 'footer', compact: false, layout: footerLayout };
        }
        if (b.type === 'button' && prevSlot === 'header') {
          return { ...b, slot: 'footer', size: 'md', layout: footerLayout };
        }
        return { ...b, slot: 'footer', layout: footerLayout };
      }

      // Moving to body
      const bodyLayout: ElementLayout = {
        ...baseLayout,
        widthMode: b.type === 'icon' ? 'hug' : prevSlot === 'header' ? 'fill' : baseLayout.widthMode,
      };
      if (b.type === 'switch' && prevSlot === 'header') {
        return { ...b, slot: 'body', compact: false, layout: bodyLayout };
      }
      if (b.type === 'button' && prevSlot === 'header') {
        return { ...b, slot: 'body', size: 'md', layout: bodyLayout };
      }
      return { ...b, slot: 'body', layout: bodyLayout };
    });
  };

  const offsetX = selection.kind === 'cta' ? activeCta.offsetX : activeLayout.offsetX;
  const offsetY = selection.kind === 'cta' ? activeCta.offsetY : activeLayout.offsetY;

  const activeElementAnimation: ElementAnimation =
    (selection.kind === 'cta' ? activeCta.animation : activeLayout.animation) ??
    DEFAULT_ELEMENT_ANIMATION;

  const hasActiveElementAnimation =
    activeElementAnimation.entrance !== 'none' ||
    activeElementAnimation.loop !== 'none' ||
    activeElementAnimation.tapEffect !== 'none';

  const updateSelectedElementAnimation = (updater: (a: ElementAnimation) => ElementAnimation) => {
    const next = updater(activeElementAnimation);
    const cleaned =
      next.entrance === 'none' && next.loop === 'none' && next.tapEffect === 'none'
        ? undefined
        : next;
    if (selection.kind === 'cta') {
      updateCtaStyle((c) => ({ ...c, animation: cleaned }));
    } else if (selectedBlock) {
      updateSelectedBlockLayout((l) => ({ ...l, animation: cleaned }));
    }
  };

  const applyAutoStaggerToScreen = () => {
    onUpdateScreen((s) => {
      let step = 0;
      const nextBlocks = s.blocks.map((b) => {
        const delayMs = step * 75;
        step += 1;
        const isHeader = b.slot === 'header';
        const isVisual =
          b.type === 'media' || b.type === 'badge' || b.type === 'hero' || b.type === 'icon';
        const isInteractive = INTERACTIVE_MOTION_TYPES.has(b.type);
        const anim: ElementAnimation = {
          entrance: isHeader ? 'slide_down' : isVisual ? 'pop' : 'slide_up',
          durationMs: isVisual ? 420 : 360,
          delayMs,
          easing: isVisual ? 'spring' : 'ease_out',
          loop: b.type === 'media' ? 'float' : 'none',
          tapEffect: isInteractive ? 'scale' : 'none',
        };
        return {
          ...b,
          layout: {
            ...(b.layout ?? DEFAULT_LAYOUT),
            animation: anim,
          },
        };
      });
      const ctaAnim: ElementAnimation = {
        entrance: 'slide_up',
        durationMs: 380,
        delayMs: step * 75,
        easing: 'spring',
        loop: 'none',
        tapEffect: 'scale',
      };
      return {
        ...s,
        blocks: nextBlocks,
        ctaStyle: s.hideCta
          ? s.ctaStyle
          : { ...(s.ctaStyle ?? DEFAULT_CTA), animation: ctaAnim },
      };
    });
    onReplayAnimations?.();
  };

  const renderElementMotionSection = (idPrefix: 'design' | 'proto') => {
    if (!selectedBlock && selection.kind !== 'cta') return null;
    const isInteractiveTarget =
      selection.kind === 'cta' ||
      (selectedBlock ? INTERACTIVE_MOTION_TYPES.has(selectedBlock.type) : false);
    const presets = getRelevantMotionPresets(selection, selectedBlock);
    const animModeKey = selection.kind === 'cta' ? 'ctaStyle.animation' : 'layout.animation';

    return (
      <FigSection
        key={`${idPrefix}-${selectedBlock?.id ?? selection.kind}`}
        id="element-animation"
        title={<>Element Animation {renderModeTag(animModeKey)}</>}
        empty={idPrefix === 'design' && !hasActiveElementAnimation}
        addLabel="Add element animation"
        actions={
          <>
            {onReplayAnimations && (
              <button
                type="button"
                className="ghost-sm-btn"
                title="Replay animation on phone preview"
                onClick={onReplayAnimations}
              >
                <IconPlay size={10} /> Replay
              </button>
            )}
          </>
        }
      >

        {/* Relevant 1-Click Presets */}
        <div className="motion-preset-strip" role="group" aria-label="Element Animation Presets">
          {presets.map((preset) => {
            const isActive =
              activeElementAnimation.entrance === preset.animation.entrance &&
              activeElementAnimation.loop === preset.animation.loop &&
              activeElementAnimation.tapEffect === preset.animation.tapEffect;
            return (
              <button
                key={preset.id}
                type="button"
                className={`motion-preset-pill ${isActive ? 'active' : ''}`}
                onClick={() => {
                  updateSelectedElementAnimation(() => preset.animation);
                  onReplayAnimations?.();
                }}
              >
                {preset.label}
              </button>
            );
          })}
        </div>

        <div className="fig-grid-2">
          <div className="field">
            <label htmlFor={`${idPrefix}-el-entrance`}>Entrance</label>
            <select
              id={`${idPrefix}-el-entrance`}
              value={activeElementAnimation.entrance}
              onChange={(e) =>
                updateSelectedElementAnimation((a) => ({
                  ...a,
                  entrance: e.target.value as ElementEntranceAnimation,
                }))
              }
            >
              <option value="none">Instant (None)</option>
              <option value="fade">Fade In</option>
              <option value="slide_up">Slide Up</option>
              <option value="slide_down">Slide Down</option>
              <option value="slide_left">Slide Left</option>
              <option value="slide_right">Slide Right</option>
              <option value="scale_in">Scale In</option>
              <option value="pop">Spring Pop</option>
              <option value="blur_in">Blur Reveal</option>
            </select>
          </div>

          <div className="field">
            <label htmlFor={`${idPrefix}-el-easing`}>Curve</label>
            <select
              id={`${idPrefix}-el-easing`}
              value={activeElementAnimation.easing}
              disabled={activeElementAnimation.entrance === 'none'}
              onChange={(e) =>
                updateSelectedElementAnimation((a) => ({
                  ...a,
                  easing: e.target.value as ElementAnimationEasing,
                }))
              }
            >
              <option value="ease_out">Ease Out</option>
              <option value="spring">Spring</option>
              <option value="ease_in_out">Ease In-Out</option>
              <option value="linear">Linear</option>
            </select>
          </div>
        </div>

        {activeElementAnimation.entrance !== 'none' && (
          <div className="fig-grid-2">
            <label className="fig-num-input">
              <span>Dur ms</span>
              <input
                aria-label="Element animation duration in milliseconds"
                type="number"
                min={80}
                max={2000}
                step={20}
                value={activeElementAnimation.durationMs}
                onChange={(e) =>
                  updateSelectedElementAnimation((a) => ({
                    ...a,
                    durationMs: Math.max(80, Math.min(2000, Number(e.target.value) || 380)),
                  }))
                }
              />
            </label>
            <label className="fig-num-input">
              <span>Delay</span>
              <input
                aria-label="Element animation delay in milliseconds"
                type="number"
                min={0}
                max={3000}
                step={25}
                value={activeElementAnimation.delayMs}
                onChange={(e) =>
                  updateSelectedElementAnimation((a) => ({
                    ...a,
                    delayMs: Math.max(0, Math.min(3000, Number(e.target.value) || 0)),
                  }))
                }
              />
            </label>
          </div>
        )}

        <div className={isInteractiveTarget ? 'fig-grid-2' : undefined}>
          <div className="field">
            <label htmlFor={`${idPrefix}-el-loop`}>Ambient Loop</label>
            <select
              id={`${idPrefix}-el-loop`}
              value={activeElementAnimation.loop}
              onChange={(e) =>
                updateSelectedElementAnimation((a) => ({
                  ...a,
                  loop: e.target.value as ElementLoopAnimation,
                }))
              }
            >
              <option value="none">None</option>
              <option value="float">Gentle Float</option>
              <option value="pulse">Soft Pulse</option>
              <option value="shimmer">Glow Shimmer</option>
              <option value="wiggle">Playful Wiggle</option>
            </select>
          </div>

          {isInteractiveTarget && (
            <div className="field">
              <label htmlFor={`${idPrefix}-el-tap`}>Press Effect</label>
              <select
                id={`${idPrefix}-el-tap`}
                value={activeElementAnimation.tapEffect}
                onChange={(e) =>
                  updateSelectedElementAnimation((a) => ({
                    ...a,
                    tapEffect: e.target.value as ElementTapEffect,
                  }))
                }
              >
                <option value="none">None</option>
                <option value="scale">Press Scale</option>
                <option value="bounce">Spring Bounce</option>
                <option value="glow">Accent Glow</option>
              </select>
            </div>
          )}
        </div>

        {hasActiveElementAnimation && (
          <div className="motion-summary-row">
            <span className="motion-summary-text">
              {summarizeElementAnimation(activeElementAnimation)}
            </span>
            <button
              type="button"
              className="ghost-sm-btn"
              onClick={() => updateSelectedElementAnimation(() => DEFAULT_ELEMENT_ANIMATION)}
            >
              Clear
            </button>
          </div>
        )}
      </FigSection>
    );
  };

  const agentActive = Boolean(agentTab?.active);
  const tabStrip = (
    <div className="tabs" role="tablist" aria-label="Inspector Modes">
      {agentTab && (
        <button
          type="button"
          role="tab"
          aria-selected={agentActive}
          className={`tab-btn ${agentActive ? 'active' : ''}`}
          onClick={agentTab.onSelect}
        >
          Agent
        </button>
      )}
      {(
        [
          ['design', 'Style'],
          ['prototype', 'Prototype'],
          ['theme', 'Theme'],
          ['code', 'Code'],
        ] as const
      ).map(([id, label]) => (
        <button
          key={id}
          type="button"
          role="tab"
          aria-selected={!agentActive && tab === id}
          className={`tab-btn ${!agentActive && tab === id ? 'active' : ''}`}
          onClick={() => onChangeTab(id)}
        >
          {label}
        </button>
      ))}
    </div>
  );

  if (agentTab && agentActive) {
    return (
      <aside className="pane right-pane" aria-label="Design Inspector">
        {tabStrip}
        {agentTab.panel}
      </aside>
    );
  }

  return (
    <LookColors value={{ flowColors: activeFlowColors, savedStyles: savedColorStyles, onSaveStyle: onSaveColorStyle, onDeleteStyle: onDeleteColorStyle }}>
    <aside className="pane right-pane" aria-label="Design Inspector">
      {tabStrip}

      {/* Quick Selection Strip */}
      {tab === 'design' && (
        <div className="selection-bar" role="group" aria-label="Selected Target">
          <button
            type="button"
            className={`sel-chip ${selection.kind === 'frame' ? 'active' : ''}`}
            onClick={() => onSelectTarget({ kind: 'frame' })}
          >
            Frame
          </button>
          <button
            type="button"
            className={`sel-chip ${selection.kind === 'header' ? 'active' : ''}`}
            onClick={() => onSelectTarget({ kind: 'header' })}
          >
            Header
          </button>
          {!screen.hideCta && (
            <button
              type="button"
              className={`sel-chip ${selection.kind === 'cta' ? 'active' : ''}`}
              onClick={() => onSelectTarget({ kind: 'cta' })}
            >
              CTA
            </button>
          )}
          <button
            type="button"
            className="sel-chip add-chip"
            onClick={() => onOpenAddElement()}
          >
            + Element
          </button>
        </div>
      )}

      <div className="inspector-body" role="tabpanel">
        {tab === 'design' && (
          <div className="field-stack">
            {/* Active Selection Header + Quick Layer Actions */}
            <div className="selection-heading-bar">
              <div className="selection-title-col">
                <strong>
                  {selection.kind === 'frame'
                    ? `Frame · ${screen.name}`
                    : selection.kind === 'header'
                      ? 'Header & Progress Bar'
                      : selection.kind === 'cta'
                        ? 'Footer CTA Button'
                        : selectedBlock
                          ? getBlockDisplayName(selectedBlock)
                          : 'Select an Element'}
                </strong>
                <span className="selection-tip">
                  {selectedBlock || selection.kind === 'cta'
                    ? 'Drag it on the phone, or use the arrow keys'
                    : 'Tap any layer on the phone to edit individually'}
                </span>
              </div>

              {selectedBlock && (
                <div className="layer-quick-actions">
                  <button
                    type="button"
                    className="mini-icon-btn"
                    aria-label="Move layer up"
                    disabled={selectedBlockIdx <= 0}
                    onClick={() => onMoveBlock(selectedBlock.id, -1)}
                  >
                    <IconChevronUp size={13} />
                  </button>
                  <button
                    type="button"
                    className="mini-icon-btn"
                    aria-label="Move layer down"
                    disabled={selectedBlockIdx >= screen.blocks.length - 1}
                    onClick={() => onMoveBlock(selectedBlock.id, 1)}
                  >
                    <IconChevronDown size={13} />
                  </button>
                  <button
                    type="button"
                    className="mini-icon-btn"
                    aria-label="Duplicate layer"
                    onClick={() => onDuplicateBlock(selectedBlock.id)}
                  >
                    <IconCopy size={12} />
                  </button>
                  {screen.blocks.length > 1 && (
                    <button
                      type="button"
                      className="mini-icon-btn danger"
                      aria-label="Delete layer"
                      onClick={() => onDeleteBlock(selectedBlock.id)}
                    >
                      <IconTrash size={12} />
                    </button>
                  )}
                </div>
              )}
            </div>

            {/* APPEARANCE MODE SCOPE BAR (BOTH / LIGHT / DARK) */}
            <div className={`mode-scope-card scope-${editModeScope}`}>
              <div className="mode-scope-seg" role="group" aria-label="Edit values for color mode">
                <button
                  type="button"
                  className={`mode-scope-btn ${editModeScope === 'both' ? 'active' : ''}`}
                  aria-pressed={editModeScope === 'both'}
                  onClick={() => onChangeEditModeScope('both')}
                >
                  <span>Both</span>
                </button>
                <button
                  type="button"
                  className={`mode-scope-btn ${editModeScope === 'light' ? 'active light' : ''}`}
                  aria-pressed={editModeScope === 'light'}
                  onClick={() => onChangeEditModeScope('light')}
                >
                  <IconSun size={12} />
                  <span>Light</span>
                  {lightOverrideKeys.length > 0 && (
                    <span className="mode-count-pill tabular">{lightOverrideKeys.length}</span>
                  )}
                </button>
                <button
                  type="button"
                  className={`mode-scope-btn ${editModeScope === 'dark' ? 'active dark' : ''}`}
                  aria-pressed={editModeScope === 'dark'}
                  onClick={() => onChangeEditModeScope('dark')}
                >
                  <IconMoon size={12} />
                  <span>Dark</span>
                  {darkOverrideKeys.length > 0 && (
                    <span className="mode-count-pill tabular">{darkOverrideKeys.length}</span>
                  )}
                </button>
              </div>

              <div className="mode-scope-meta">
                {editModeScope === 'both' ? (
                  <span className="mode-scope-hint">
                    Shared base values · Previewing{' '}
                    <strong>{colorMode === 'light' ? 'Light' : 'Dark'}</strong>
                    {(lightOverrideKeys.length > 0 || darkOverrideKeys.length > 0) &&
                      ` · ${lightOverrideKeys.length}L / ${darkOverrideKeys.length}D custom`}
                  </span>
                ) : (
                  <>
                    <span className="mode-scope-hint">
                      Editing <strong>{editModeScope === 'light' ? 'Light Mode' : 'Dark Mode'}</strong>{' '}
                      {activeOverrideKeys.length > 0
                        ? `(${activeOverrideKeys.length} custom)`
                        : '(inheriting Both)'}
                    </span>
                    <div className="mode-scope-actions">
                      {otherMode && otherOverrideCount > 0 && (
                        <button
                          type="button"
                          className="ghost-sm-btn"
                          title={`Copy ${otherMode} mode overrides into ${editModeScope} mode`}
                          onClick={() => onCopyModeOverrides(selection, otherMode, editModeScope)}
                        >
                          Copy {otherMode === 'light' ? 'Light' : 'Dark'}
                        </button>
                      )}
                      {activeOverrideKeys.length > 0 && (
                        <button
                          type="button"
                          className="ghost-sm-btn"
                          onClick={() => onResetModeOverrides(selection, editModeScope)}
                        >
                          <IconRotate size={11} /> Reset
                        </button>
                      )}
                    </div>
                  </>
                )}
              </div>
            </div>

            {/* FRAME / HEADER SETTINGS */}
            {(selection.kind === 'frame' || selection.kind === 'header') && (
              <FigSection
                id="screen-frame-and-navigation"
                title={<>Screen Frame &amp; Navigation</>}
              >
                <div className="field">
                  <label htmlFor="screen-name-input">
                    Screen Name {editModeScope !== 'both' && <span className="field-shared-note">(shared)</span>}
                  </label>
                  <input
                    id="screen-name-input"
                    autoComplete="off"
                    value={screen.name}
                    onChange={(e) => onUpdateScreen((s) => ({ ...s, name: e.target.value }))}
                  />
                </div>

                <div className="fig-grid-2">
                  <div className="field">
                    <label htmlFor="screen-valign">
                      Vertical Stack {renderModeTag('contentAlign')}
                    </label>
                    <select
                      id="screen-valign"
                      value={screen.contentAlign}
                      onChange={(e) =>
                        onUpdateScreen((s) => ({
                          ...s,
                          contentAlign: e.target.value as 'top' | 'center' | 'bottom',
                        }))
                      }
                    >
                      <option value="top">Top</option>
                      <option value="center">Center</option>
                      <option value="bottom">Bottom</option>
                    </select>
                  </div>
                  <label className="fig-num-input self-end">
                    <span>Gap {renderModeTag('contentGap')}</span>
                    <input
                      aria-label="Element spacing gap in pixels"
                      type="number"
                      min={0}
                      max={40}
                      value={screen.contentGap ?? 12}
                      onChange={(e) =>
                        onUpdateScreen((s) => ({
                          ...s,
                          contentGap: Math.max(0, Math.min(40, Number(e.target.value) || 0)),
                        }))
                      }
                    />
                  </label>
                </div>

                <div className="toggle-grid">
                  <label className="checkbox-chip">
                    <input
                      type="checkbox"
                      checked={screen.showProgress}
                      onChange={(e) =>
                        onUpdateScreen((s) => ({ ...s, showProgress: e.target.checked }))
                      }
                    />
                    <span>Progress Bar {renderModeTag('showProgress')}</span>
                  </label>
                  <label className="checkbox-chip">
                    <input
                      type="checkbox"
                      checked={screen.showBack}
                      onChange={(e) =>
                        onUpdateScreen((s) => ({ ...s, showBack: e.target.checked }))
                      }
                    />
                    <span>Back Button {renderModeTag('showBack')}</span>
                  </label>
                  <label className="checkbox-chip">
                    <input
                      type="checkbox"
                      checked={screen.skipAllowed}
                      onChange={(e) =>
                        onUpdateScreen((s) => ({ ...s, skipAllowed: e.target.checked }))
                      }
                    />
                    <span>Skip Button {renderModeTag('skipAllowed')}</span>
                  </label>
                  <label className="checkbox-chip">
                    <input
                      type="checkbox"
                      checked={screen.hideCta}
                      onChange={(e) =>
                        onUpdateScreen((s) => ({ ...s, hideCta: e.target.checked }))
                      }
                    />
                    <span>Hide Footer CTA {renderModeTag('hideCta')}</span>
                  </label>
                </div>

                {selection.kind === 'header' && (
                  <button
                    type="button"
                    className="add-gallery-cta"
                    onClick={() => onOpenAddElement('header')}
                  >
                    <IconPlus size={13} />
                    <span>Add Icon, Switch, or Button to Header…</span>
                  </button>
                )}
              </FigSection>
            )}

            {/* PER-SCREEN CANVAS FILL (When Frame selected — independently editable for Light / Dark!) */}
            {selection.kind === 'frame' && (
              <FigSection
                id="screen-canvas-fill"
                title={<>Screen Canvas Fill {renderModeTag('backgroundFill')}</>}
                actions={
                  <>
                    {screen.backgroundFill && (
                      <button
                        type="button"
                        className="ghost-sm-btn"
                        onClick={() =>
                          onUpdateScreen((s) => ({ ...s, backgroundFill: undefined }))
                        }
                      >
                        Use Theme
                      </button>
                    )}
                  </>
                }
              >

                {!screen.backgroundFill ? (
                  <button
                    type="button"
                    className="add-gallery-cta"
                    onClick={() =>
                      onUpdateScreen((s) => ({
                        ...s,
                        backgroundFill: { kind: 'solid', color: activeTheme.background },
                      }))
                    }
                  >
                    <IconPlus size={13} />
                    <span>Override Screen Background Fill</span>
                  </button>
                ) : (
                  <>
                    <div className="inline-seg" role="group" aria-label="Screen Background Fill Type">
                      {(
                        [
                          ['solid', 'Solid'],
                          ['linear', 'Linear'],
                          ['radial', 'Radial'],
                        ] as const
                      ).map(([kind, label]) => {
                        const sFill = screen.backgroundFill!;
                        return (
                          <button
                            key={kind}
                            type="button"
                            className={sFill.kind === kind ? 'active' : ''}
                            onClick={() => {
                              if (kind === 'solid') {
                                const c =
                                  sFill.kind === 'solid'
                                    ? sFill.color
                                    : sFill.stops[0]?.color ?? activeTheme.background;
                                onUpdateScreen((s) => ({
                                  ...s,
                                  backgroundFill: { kind: 'solid', color: c },
                                }));
                              } else if (kind === 'linear') {
                                onUpdateScreen((s) => ({
                                  ...s,
                                  backgroundFill: {
                                    kind: 'linear',
                                    angle: sFill.kind === 'linear' ? sFill.angle : 165,
                                    stops:
                                      sFill.kind === 'solid'
                                        ? [
                                            { id: 'sf1', color: sFill.color, position: 0, opacity: 100 },
                                            {
                                              id: 'sf2',
                                              color: activeTheme.surface,
                                              position: 100,
                                              opacity: 100,
                                            },
                                          ]
                                        : sFill.stops,
                                  },
                                }));
                              } else {
                                onUpdateScreen((s) => ({
                                  ...s,
                                  backgroundFill: {
                                    kind: 'radial',
                                    stops:
                                      sFill.kind === 'solid'
                                        ? [
                                            { id: 'sf1', color: activeTheme.accent, position: 0, opacity: 42 },
                                            { id: 'sf2', color: sFill.color, position: 100, opacity: 100 },
                                          ]
                                        : sFill.stops,
                                  },
                                }));
                              }
                            }}
                          >
                            {label}
                          </button>
                        );
                      })}
                    </div>

                    <FillPickerTrigger
                      id="scr-bg-fill-picker"
                      fill={screen.backgroundFill}
                      onFillChange={(nextFill) =>
                        onUpdateScreen((s) => ({ ...s, backgroundFill: nextFill }))
                      }
                      gradientFallbackHex={activeTheme.surface}
                      flowColors={activeFlowColors}
                      savedStyles={savedColorStyles}
                      onSaveStyle={onSaveColorStyle}
                      onDeleteStyle={onDeleteColorStyle}
                      ariaLabel="Edit screen background fill"
                    />

                    {screen.backgroundFill.kind === 'solid' ? (
                      <div className="color-field">
                        <label htmlFor="scr-bg-solid">Fill Color</label>
                        <div className="color-control">
                          <ColorPickerTrigger
                            id="scr-bg-solid"
                            value={screen.backgroundFill.color}
                            onChange={(hex) =>
                              onUpdateScreen((s) => ({
                                ...s,
                                backgroundFill: { kind: 'solid', color: hex },
                              }))
                            }
                            flowColors={activeFlowColors}
                            savedStyles={savedColorStyles}
                            onSaveStyle={onSaveColorStyle}
                            onDeleteStyle={onDeleteColorStyle}
                            ariaLabel="Screen fill color"
                          />
                        </div>
                      </div>
                    ) : (
                      <>
                        {screen.backgroundFill.kind === 'linear' && (
                          <div className="field">
                            <label htmlFor="scr-grad-angle">
                              Angle (<span className="tabular">{screen.backgroundFill.angle}°</span>)
                            </label>
                            <input
                              id="scr-grad-angle"
                              type="range"
                              min={0}
                              max={360}
                              value={screen.backgroundFill.angle}
                              onChange={(e) =>
                                onUpdateScreen((s) =>
                                  s.backgroundFill?.kind === 'linear'
                                    ? {
                                        ...s,
                                        backgroundFill: {
                                          ...s.backgroundFill,
                                          angle: Number(e.target.value),
                                        },
                                      }
                                    : s,
                                )
                              }
                            />
                          </div>
                        )}
                        <div className="sublist">
                          <div className="sublist-header">
                            <span>Stops ({screen.backgroundFill.stops.length})</span>
                            {screen.backgroundFill.stops.length < 6 && (
                              <button
                                type="button"
                                className="ghost-sm-btn"
                                onClick={() =>
                                  onUpdateScreen((s) => {
                                    if (!s.backgroundFill || s.backgroundFill.kind === 'solid') return s;
                                    const newStop: GradientStop = {
                                      id: `sf_${Date.now().toString(36).slice(-3)}`,
                                      color: activeTheme.primary,
                                      position: 50,
                                      opacity: 100,
                                    };
                                    return {
                                      ...s,
                                      backgroundFill: {
                                        ...s.backgroundFill,
                                        stops: [...s.backgroundFill.stops, newStop],
                                      },
                                    };
                                  })
                                }
                              >
                                <IconPlus size={12} /> Stop
                              </button>
                            )}
                          </div>
                          {screen.backgroundFill.stops.map((stop, idx) => (
                            <div key={stop.id} className="grad-stop-row">
                              <input
                                aria-label={`Screen stop ${idx + 1} position percent`}
                                className="stop-pct-input tabular"
                                type="number"
                                min={0}
                                max={100}
                                value={stop.position}
                                onChange={(e) => {
                                  const position = Math.max(0, Math.min(100, Number(e.target.value) || 0));
                                  onUpdateScreen((s) => {
                                    if (!s.backgroundFill || s.backgroundFill.kind === 'solid') return s;
                                    return {
                                      ...s,
                                      backgroundFill: {
                                        ...s.backgroundFill,
                                        stops: s.backgroundFill.stops.map((st, i) =>
                                          i === idx ? { ...st, position } : st,
                                        ),
                                      },
                                    };
                                  });
                                }}
                              />
                              <ColorPickerTrigger
                                compact
                                showHex={false}
                                value={stop.color}
                                alpha={stop.opacity}
                                onChange={(hex) =>
                                  onUpdateScreen((s) => {
                                    if (!s.backgroundFill || s.backgroundFill.kind === 'solid') return s;
                                    return {
                                      ...s,
                                      backgroundFill: {
                                        ...s.backgroundFill,
                                        stops: s.backgroundFill.stops.map((st, i) =>
                                          i === idx ? { ...st, color: hex } : st,
                                        ),
                                      },
                                    };
                                  })
                                }
                                onAlphaChange={(opacity) =>
                                  onUpdateScreen((s) => {
                                    if (!s.backgroundFill || s.backgroundFill.kind === 'solid') return s;
                                    return {
                                      ...s,
                                      backgroundFill: {
                                        ...s.backgroundFill,
                                        stops: s.backgroundFill.stops.map((st, i) =>
                                          i === idx ? { ...st, opacity } : st,
                                        ),
                                      },
                                    };
                                  })
                                }
                                flowColors={activeFlowColors}
                                savedStyles={savedColorStyles}
                                onSaveStyle={onSaveColorStyle}
                                onDeleteStyle={onDeleteColorStyle}
                                ariaLabel={`Screen stop ${idx + 1} color`}
                              />
                              <span className="color-hex" translate="no">
                                {stop.color}
                              </span>
                              <input
                                aria-label={`Screen stop ${idx + 1} opacity percent`}
                                className="stop-pct-input tabular"
                                type="number"
                                min={0}
                                max={100}
                                value={stop.opacity}
                                onChange={(e) => {
                                  const opacity = Math.max(0, Math.min(100, Number(e.target.value) || 0));
                                  onUpdateScreen((s) => {
                                    if (!s.backgroundFill || s.backgroundFill.kind === 'solid') return s;
                                    return {
                                      ...s,
                                      backgroundFill: {
                                        ...s.backgroundFill,
                                        stops: s.backgroundFill.stops.map((st, i) =>
                                          i === idx ? { ...st, opacity } : st,
                                        ),
                                      },
                                    };
                                  });
                                }}
                              />
                              {screen.backgroundFill &&
                                screen.backgroundFill.kind !== 'solid' &&
                                screen.backgroundFill.stops.length > 2 && (
                                  <button
                                    type="button"
                                    className="icon-btn danger"
                                    aria-label={`Remove screen stop ${idx + 1}`}
                                    onClick={() =>
                                      onUpdateScreen((s) => {
                                        if (!s.backgroundFill || s.backgroundFill.kind === 'solid') return s;
                                        return {
                                          ...s,
                                          backgroundFill: {
                                            ...s.backgroundFill,
                                            stops: s.backgroundFill.stops.filter((_, i) => i !== idx),
                                          },
                                        };
                                      })
                                    }
                                  >
                                    <IconTrash size={12} />
                                  </button>
                                )}
                            </div>
                          ))}
                        </div>
                      </>
                    )}
                  </>
                )}
              </FigSection>
            )}

            {/* FULL-SCREEN BACKGROUND MEDIA LAYER (When Frame selected) */}
            {selection.kind === 'frame' && (
              <FigSection
                id="full-screen-background-visual"
                title={<>Full-Screen Background Visual {renderModeTag('backgroundMedia')}</>}
                actions={
                  <>
                    {screen.backgroundMedia && (
                      <button
                        type="button"
                        className="ghost-sm-btn"
                        onClick={() =>
                          onUpdateScreen((s) => ({ ...s, backgroundMedia: undefined }))
                        }
                      >
                        Clear
                      </button>
                    )}
                  </>
                }
              >

                {!screen.backgroundMedia ? (
                  <button
                    type="button"
                    className="add-gallery-cta"
                    onClick={() =>
                      onUpdateScreen((s) => ({
                        ...s,
                        backgroundMedia: {
                          media: {
                            kind: 'image_url',
                            url: 'https://images.unsplash.com/photo-1546069901-ba9599a7e63c?w=800&q=80',
                            alt: 'Full-screen background visual',
                            cacheWithNextImage: true,
                            width: 393,
                            height: 852,
                            fit: 'cover',
                          },
                          overlayOpacity: 50,
                          blurPx: 0,
                        },
                      }))
                    }
                  >
                    <IconPlus size={13} />
                    <span>Add Full-Screen Image / Illustration / Lottie</span>
                  </button>
                ) : (
                  <>
                    <MediaPicker
                      value={screen.backgroundMedia.media}
                      onChange={(next) =>
                        onUpdateScreen((s) => ({
                          ...s,
                          backgroundMedia: next
                            ? {
                                ...(s.backgroundMedia ?? { overlayOpacity: 50, blurPx: 0 }),
                                media: next,
                              }
                            : undefined,
                        }))
                      }
                      primaryColor={activeTheme.primary}
                      accentColor={activeTheme.accent}
                    />

                    <div className="field">
                      <label htmlFor="bg-scrim">
                        Dark Scrim Overlay (
                        <span className="tabular">{screen.backgroundMedia.overlayOpacity}%</span>)
                      </label>
                      <input
                        id="bg-scrim"
                        type="range"
                        min={0}
                        max={90}
                        value={screen.backgroundMedia.overlayOpacity}
                        onChange={(e) =>
                          onUpdateScreen((s) => ({
                            ...s,
                            backgroundMedia: s.backgroundMedia
                              ? { ...s.backgroundMedia, overlayOpacity: Number(e.target.value) }
                              : undefined,
                          }))
                        }
                      />
                    </div>

                    <div className="field">
                      <label htmlFor="bg-blur">
                        Background Blur (
                        <span className="tabular">{screen.backgroundMedia.blurPx} px</span>)
                      </label>
                      <input
                        id="bg-blur"
                        type="range"
                        min={0}
                        max={24}
                        value={screen.backgroundMedia.blurPx}
                        onChange={(e) =>
                          onUpdateScreen((s) => ({
                            ...s,
                            backgroundMedia: s.backgroundMedia
                              ? { ...s.backgroundMedia, blurPx: Number(e.target.value) }
                              : undefined,
                          }))
                        }
                      />
                    </div>
                  </>
                )}
              </FigSection>
            )}

            {selection.kind === 'frame' && (
              <FigSection id="stickers-and-pattern" title={<>Stickers &amp; Pattern</>} empty={!screen.decor && !screen.inkColor} addLabel="Add stickers or a pattern">
                <DecorFields
                  decor={screen.decor}
                  inkColor={screen.inkColor}
                  textColor={activeTheme.textPrimary}
                  surface={activeTheme.surface}
                  onChange={(decor) => onUpdateScreen((s) => ({ ...s, decor }))}
                  onInkChange={(inkColor) => onUpdateScreen((s) => ({ ...s, inkColor }))}
                  tag={renderModeTag}
                />
              </FigSection>
            )}

            {/* INDEPENDENT POSITION, ALIGNMENT & DIMENSIONS (SELECTED BLOCK OR CTA) */}
            {/* TEXT: what it says and how its letters look */}
            {selection.kind === 'cta' && (
              <FigSection id="text" title="Text">
                <div className="field">
                  <label htmlFor="cta-lbl">
                    Button Text {renderModeTag('ctaLabel')}
                  </label>
                  <input
                    id="cta-lbl"
                    autoComplete="off"
                    value={screen.ctaLabel}
                    onChange={(e) => onUpdateScreen((s) => ({ ...s, ctaLabel: e.target.value }))}
                  />
                </div>
                <TextStyleFields
                  {...textFonts}
                  value={activeCta.textStyle}
                  weight={700}
                  usual={headingFont(activeTheme)}
                  fontTag={renderModeTag('ctaStyle.textStyle')}
                  onChange={(style, weight) => updateCtaStyle((c) => ({ ...c, textStyle: weight === 700 ? style : { ...style, weight } }))}
                />
              </FigSection>
            )}
            {selectedBlock && ['heading', 'subtext', 'badge', 'button'].includes(selectedBlock.type) && (
              <FigSection id="text" title="Text">
                {(selectedBlock.type === 'heading' || selectedBlock.type === 'subtext') && (
                  <>
                    <div className="field">
                      <label htmlFor="txt-body">
                        {selectedBlock.type === 'heading' ? 'Headline Text' : 'Subtext / Paragraph'}{' '}
                        {renderModeTag('text')}
                      </label>
                      <textarea
                        id="txt-body"
                        rows={selectedBlock.type === 'heading' ? 2 : 3}
                        placeholder="Supports {{answers.goal.label | focus}} tokens…"
                        value={selectedBlock.text}
                        onChange={(e) =>
                          updateSelectedBlock((b) =>
                            b.type === 'heading' || b.type === 'subtext'
                              ? { ...b, text: e.target.value }
                              : b,
                          )
                        }
                      />
                    </div>

                    <TextStyleFields
                      {...textFonts}
                      value={selectedBlock.textStyle}
                      weight={Number(selectedBlock.fontWeight)}
                      usual={selectedBlock.type === 'heading' ? headingFont(activeTheme) : bodyFont(activeTheme)}
                      fontTag={renderModeTag('textStyle')}
                      weightTag={renderModeTag('fontWeight')}
                      onChange={(style, weight) =>
                        updateSelectedBlock((b) => {
                          if (b.type !== 'heading' && b.type !== 'subtext') return b;
                          // `fontWeight` goes from 400 to 800 and is all that older apps know.
                          const near = Math.min(800, Math.max(400, Math.round(weight / 100) * 100));
                          return { ...b, fontWeight: String(near) as FontWeight, textStyle: near === weight ? style : { ...style, weight } };
                        })
                      }
                    >
                      <div className="field">
                        <span className="color-field-label">Size {renderModeTag(selectedBlock.type === 'heading' && selectedBlock.displaySize ? 'displaySize' : 'fontSize')}</span>
                        <SizeInput
                          value={(selectedBlock.type === 'heading' ? selectedBlock.displaySize : undefined) ?? selectedBlock.fontSize}
                          max={selectedBlock.type === 'heading' ? 96 : 44}
                          onChange={(size) =>
                            updateSelectedBlock((b) =>
                              b.type === 'heading'
                                ? // Sizes over 44 have a field of their own, which older apps don't know.
                                  { ...b, fontSize: Math.min(44, size), displaySize: size > 44 ? size : undefined }
                                : b.type === 'subtext'
                                  ? { ...b, fontSize: size }
                                  : b,
                            )
                          }
                        />
                      </div>
                    </TextStyleFields>

                    <div className="field">
                      <label htmlFor="txt-lh">
                        Line Height (<span className="tabular">{selectedBlock.lineHeight.toFixed(2)}</span>){' '}
                        {renderModeTag('lineHeight')}
                      </label>
                      <input
                        id="txt-lh"
                        type="range"
                        min={1.0}
                        max={1.8}
                        step={0.05}
                        value={selectedBlock.lineHeight}
                        onChange={(e) =>
                          updateSelectedBlock((b) =>
                            b.type === 'heading' || b.type === 'subtext'
                              ? { ...b, lineHeight: Number(e.target.value) }
                              : b,
                          )
                        }
                      />
                    </div>

                    <div className="color-field">
                      <label htmlFor="txt-color">
                        Text Color {renderModeTag('textColor')}
                      </label>
                      <div className="color-control">
                        {selectedBlock.textColor && (
                          <button
                            type="button"
                            className="ghost-sm-btn"
                            onClick={() =>
                              updateSelectedBlock((b) =>
                                b.type === 'heading' || b.type === 'subtext'
                                  ? { ...b, textColor: undefined }
                                  : b,
                              )
                            }
                          >
                            Theme
                          </button>
                        )}
                        <ColorPickerTrigger
                          id="txt-color"
                          value={
                            selectedBlock.textColor ??
                            (selectedBlock.type === 'heading'
                              ? activeTheme.textPrimary
                              : activeTheme.textSecondary)
                          }
                          onChange={(hex) =>
                            updateSelectedBlock((b) =>
                              b.type === 'heading' || b.type === 'subtext'
                                ? { ...b, textColor: hex }
                                : b,
                            )
                          }
                          flowColors={activeFlowColors}
                          savedStyles={savedColorStyles}
                          onSaveStyle={onSaveColorStyle}
                          onDeleteStyle={onDeleteColorStyle}
                          ariaLabel="Text color"
                        />
                      </div>
                    </div>
                  </>
                )}

                {selectedBlock.type === 'badge' && (
                  <>
                    <div className="field">
                      <label htmlFor="badge-txt">
                        Badge Text {renderModeTag('text')}
                      </label>
                      <input
                        id="badge-txt"
                        autoComplete="off"
                        value={selectedBlock.text}
                        onChange={(e) =>
                          updateSelectedBlock((b) =>
                            b.type === 'badge' ? { ...b, text: e.target.value } : b,
                          )
                        }
                      />
                    </div>
                    <TextStyleFields
                      {...textFonts}
                      value={selectedBlock.textStyle}
                      weight={700}
                      usual={bodyFont(activeTheme)}
                      fontTag={renderModeTag('textStyle')}
                      onChange={(style, weight) => updateSelectedBlock((b) => (b.type === 'badge' ? { ...b, textStyle: weight === 700 ? style : { ...style, weight } } : b))}
                    />
                  </>
                )}

                {selectedBlock.type === 'button' && (
                  <>
                    <div className="field">
                      <label htmlFor="btn-lbl">
                        Button Label {renderModeTag('label')}
                      </label>
                      <input
                        id="btn-lbl"
                        autoComplete="off"
                        value={selectedBlock.label}
                        onChange={(e) =>
                          updateSelectedBlock((b) =>
                            b.type === 'button' ? { ...b, label: e.target.value } : b,
                          )
                        }
                      />
                    </div>
                    <TextStyleFields
                      {...textFonts}
                      value={selectedBlock.textStyle}
                      weight={700}
                      usual={activeTheme.headingFont ?? bodyFont(activeTheme)}
                      fontTag={renderModeTag('textStyle')}
                      onChange={(style, weight) => updateSelectedBlock((b) => (b.type === 'button' ? { ...b, textStyle: weight === 700 ? style : { ...style, weight } } : b))}
                    />
                  </>
                )}
              </FigSection>
            )}

            {(selectedBlock || selection.kind === 'cta') && (
              <>
                <FigSection
                  id="position-and-alignment"
                  title={<>Position &amp; Alignment</>}
                  actions={
                    <>
                      {(offsetX !== 0 ||
                        offsetY !== 0 ||
                        (selectedBlock && activeLayout.verticalAlign !== 'flow')) && (
                        <button
                          type="button"
                          className="ghost-sm-btn"
                          onClick={() => {
                            if (selection.kind === 'cta') {
                              updateCtaStyle((c) => ({ ...c, offsetX: 0, offsetY: 0 }));
                            } else {
                              updateSelectedBlockLayout((l) => ({
                                ...l,
                                verticalAlign: 'flow',
                                offsetX: 0,
                                offsetY: 0,
                              }));
                            }
                          }}
                        >
                          <IconRotate size={11} /> Reset
                        </button>
                      )}
                    </>
                  }
                >

                  {selectedBlock && (
                    <div className="field">
                      <label>
                        Screen Region{' '}
                        {editModeScope !== 'both' && (
                          <span className="field-shared-note">(shared)</span>
                        )}
                      </label>
                      <div className="inline-seg" role="group" aria-label="Element Screen Region">
                        {(
                          [
                            ['header', 'Header'],
                            ['body', 'Page'],
                            ['footer', 'Footer'],
                          ] as const
                        ).map(([slotId, label]) => (
                          <button
                            key={slotId}
                            type="button"
                            className={selectedBlockSlot === slotId ? 'active' : ''}
                            aria-pressed={selectedBlockSlot === slotId}
                            onClick={() => applyBlockSlot(slotId)}
                          >
                            {label}
                          </button>
                        ))}
                      </div>
                    </div>
                  )}

                  <div className="align-bar" role="group" aria-label="Element Alignment">
                    <div className="align-group">
                      <button
                        type="button"
                        className={`align-btn ${currentHAlign === 'left' ? 'active' : ''}`}
                        aria-label="Align Left"
                        title={
                          selectedBlock && selectedBlockSlot === 'header'
                            ? 'Header Left Zone'
                            : 'Align Left'
                        }
                        onClick={() => applyHorizontalAlign('left')}
                      >
                        <IconAlignLeft />
                      </button>
                      <button
                        type="button"
                        className={`align-btn ${currentHAlign === 'center' ? 'active' : ''}`}
                        aria-label="Align Center"
                        title={
                          selectedBlock && selectedBlockSlot === 'header'
                            ? 'Header Center Zone'
                            : 'Align Horizontal Center'
                        }
                        onClick={() => applyHorizontalAlign('center')}
                      >
                        <IconAlignCenterH />
                      </button>
                      <button
                        type="button"
                        className={`align-btn ${currentHAlign === 'right' ? 'active' : ''}`}
                        aria-label="Align Right"
                        title={
                          selectedBlock && selectedBlockSlot === 'header'
                            ? 'Header Right Zone'
                            : 'Align Right'
                        }
                        onClick={() => applyHorizontalAlign('right')}
                      >
                        <IconAlignRight />
                      </button>
                    </div>

                    {selectedBlock && selectedBlockSlot === 'body' && (
                      <div className="align-group" role="group" aria-label="Element Vertical Pin">
                        <button
                          type="button"
                          className={`align-btn ${activeLayout.verticalAlign === 'top' ? 'active' : ''}`}
                          aria-label="Pin Element to Top"
                          title="Pin only this element to Top (click again to return to flow)"
                          onClick={() =>
                            updateSelectedBlockLayout((l) => ({
                              ...l,
                              verticalAlign: l.verticalAlign === 'top' ? 'flow' : 'top',
                            }))
                          }
                        >
                          <IconAlignTop />
                        </button>
                        <button
                          type="button"
                          className={`align-btn ${activeLayout.verticalAlign === 'center' ? 'active' : ''}`}
                          aria-label="Pin Element to Vertical Center"
                          title="Pin only this element to Middle (click again to return to flow)"
                          onClick={() =>
                            updateSelectedBlockLayout((l) => ({
                              ...l,
                              verticalAlign: l.verticalAlign === 'center' ? 'flow' : 'center',
                            }))
                          }
                        >
                          <IconAlignCenterV />
                        </button>
                        <button
                          type="button"
                          className={`align-btn ${activeLayout.verticalAlign === 'bottom' ? 'active' : ''}`}
                          aria-label="Pin Element to Bottom"
                          title="Pin only this element to Bottom (click again to return to flow)"
                          onClick={() =>
                            updateSelectedBlockLayout((l) => ({
                              ...l,
                              verticalAlign: l.verticalAlign === 'bottom' ? 'flow' : 'bottom',
                            }))
                          }
                        >
                          <IconAlignBottom />
                        </button>
                      </div>
                    )}
                  </div>

                  {selectedBlock && onMoveLayer && (
                    <div className="field">
                      <label>Layer {renderModeTag('layout.layer')}</label>
                      <div className="align-group layer-moves" role="group" aria-label="Layer order">
                        {LAYER_MOVES.map(({ move, label, shortcut }) => {
                          const room = layerRoom(screen, selectedBlock.id);
                          return (
                            <button
                              key={move}
                              type="button"
                              className="align-btn"
                              aria-label={label}
                              title={`${label} (${formatShortcut(shortcut)})`}
                              disabled={move === 'front' || move === 'forward' ? !room.forward : !room.backward}
                              onClick={() => onMoveLayer(selectedBlock.id, move)}
                            >
                              <IconLayer move={move} />
                            </button>
                          );
                        })}
                      </div>
                    </div>
                  )}

                  <LiveOffsetFields
                    bus={dragPositionBus}
                    screenId={screen.id}
                    selection={selection}
                    offsetX={offsetX}
                    offsetY={offsetY}
                    xTag={renderModeTag(selection.kind === 'cta' ? 'ctaStyle.offsetX' : 'layout.offsetX')}
                    yTag={renderModeTag(selection.kind === 'cta' ? 'ctaStyle.offsetY' : 'layout.offsetY')}
                    onChangeX={(v) => {
                      if (selection.kind === 'cta') updateCtaStyle((c) => ({ ...c, offsetX: v }));
                      else updateSelectedBlockLayout((l) => ({ ...l, offsetX: v }));
                    }}
                    onChangeY={(v) => {
                      if (selection.kind === 'cta') updateCtaStyle((c) => ({ ...c, offsetY: v }));
                      else updateSelectedBlockLayout((l) => ({ ...l, offsetY: v }));
                    }}
                  />
                </FigSection>

                {/* DIMENSIONS & APPEARANCE */}
                <FigSection
                  id="layout-and-appearance"
                  title={<>Layout &amp; Appearance</>}
                >
                  {!selectedShape && (
                  <div className="fig-grid-2">
                    <div className="field">
                      <label htmlFor="dim-w-mode">
                        Width {renderModeTag(selection.kind === 'cta' ? 'ctaStyle.widthMode' : 'layout.widthMode')}
                      </label>
                      <select
                        id="dim-w-mode"
                        value={selection.kind === 'cta' ? activeCta.widthMode : activeLayout.widthMode}
                        onChange={(e) => {
                          const mode = e.target.value as 'fill' | 'hug' | 'fixed';
                          if (selection.kind === 'cta') {
                            updateCtaStyle((c) => ({ ...c, widthMode: mode, widthPx: c.widthPx ?? 240 }));
                          } else {
                            updateSelectedBlockLayout((l) => ({
                              ...l,
                              widthMode: mode,
                              widthPx: l.widthPx ?? 300,
                            }));
                          }
                        }}
                      >
                        <option value="fill">Fill</option>
                        <option value="hug">Hug</option>
                        <option value="fixed">Fixed px</option>
                      </select>
                    </div>

                    {selection.kind === 'cta' ? (
                      <label className="fig-num-input self-end">
                        <span>H {renderModeTag('ctaStyle.heightPx')}</span>
                        <input
                          aria-label="Button height"
                          type="number"
                          min={40}
                          max={76}
                          value={activeCta.heightPx}
                          onChange={(e) =>
                            updateCtaStyle((c) => ({
                              ...c,
                              heightPx: Math.max(40, Math.min(76, Number(e.target.value) || 52)),
                            }))
                          }
                        />
                      </label>
                    ) : (
                      <label className="fig-num-input self-end">
                        <span>Pad X {renderModeTag('layout.paddingX')}</span>
                        <input
                          aria-label="Horizontal padding"
                          type="number"
                          min={0}
                          max={48}
                          value={activeLayout.paddingX}
                          onChange={(e) =>
                            updateSelectedBlockLayout((l) => ({
                              ...l,
                              paddingX: Math.max(0, Math.min(48, Number(e.target.value) || 0)),
                            }))
                          }
                        />
                      </label>
                    )}
                  </div>
                  )}

                  {((selection.kind === 'cta' && activeCta.widthMode === 'fixed') ||
                    (selectedBlock && !selectedShape && activeLayout.widthMode === 'fixed')) && (
                    <label className="fig-num-input">
                      <span>
                        W {renderModeTag(selection.kind === 'cta' ? 'ctaStyle.widthPx' : 'layout.widthPx')}
                      </span>
                      <input
                        aria-label="Fixed width in pixels"
                        type="number"
                        min={60}
                        max={380}
                        value={
                          selection.kind === 'cta'
                            ? activeCta.widthPx ?? 240
                            : activeLayout.widthPx ?? 300
                        }
                        onChange={(e) => {
                          const w = Math.max(60, Math.min(380, Number(e.target.value) || 240));
                          if (selection.kind === 'cta') updateCtaStyle((c) => ({ ...c, widthPx: w }));
                          else updateSelectedBlockLayout((l) => ({ ...l, widthPx: w }));
                        }}
                      />
                    </label>
                  )}

                  <div className="fig-grid-2">
                    <label className="fig-num-input">
                      <span>Op% {renderModeTag(selection.kind === 'cta' ? 'ctaStyle.opacity' : 'layout.opacity')}</span>
                      <input
                        aria-label="Opacity percentage"
                        type="number"
                        min={10}
                        max={100}
                        value={selection.kind === 'cta' ? activeCta.opacity : activeLayout.opacity}
                        onChange={(e) => {
                          const op = Math.max(10, Math.min(100, Number(e.target.value) || 100));
                          if (selection.kind === 'cta') updateCtaStyle((c) => ({ ...c, opacity: op }));
                          else updateSelectedBlockLayout((l) => ({ ...l, opacity: op }));
                        }}
                      />
                    </label>
                    {!selectedShape && (
                    <label className="fig-num-input">
                      <span>Rad {renderModeTag(selection.kind === 'cta' ? 'ctaStyle.cornerRadius' : 'layout.cornerRadius')}</span>
                      <input
                        aria-label="Corner radius"
                        type="number"
                        min={0}
                        max={36}
                        value={
                          selection.kind === 'cta'
                            ? activeCta.cornerRadius ?? activeTheme.radius
                            : activeLayout.cornerRadius ?? activeTheme.radius
                        }
                        onChange={(e) => {
                          const rad = Math.max(0, Math.min(36, Number(e.target.value) || 0));
                          if (selection.kind === 'cta') updateCtaStyle((c) => ({ ...c, cornerRadius: rad }));
                          else updateSelectedBlockLayout((l) => ({ ...l, cornerRadius: rad }));
                        }}
                      />
                    </label>
                    )}
                  </div>

                  {!selectedShape && (
                  <div className="field">
                    <label htmlFor="elem-fx">
                      Effect {renderModeTag(selection.kind === 'cta' ? 'ctaStyle.effect' : 'layout.effect')}
                    </label>
                    <select
                      id="elem-fx"
                      value={selection.kind === 'cta' ? activeCta.effect : activeLayout.effect}
                      onChange={(e) => {
                        const effect = e.target.value as EffectKind;
                        if (selection.kind === 'cta') updateCtaStyle((c) => ({ ...c, effect }));
                        else updateSelectedBlockLayout((l) => ({ ...l, effect }));
                      }}
                    >
                      <option value="none">None</option>
                      <option value="drop_shadow">Drop Shadow</option>
                      <option value="inner_shadow">Inner Shadow</option>
                      <option value="glass">Glass</option>
                      <option value="background_blur">Background Blur</option>
                    </select>
                  </div>
                  )}

                  {/* ELEMENT SURFACE & COLOR OVERRIDES (For Compound / Card Blocks) */}
                  {selectedBlock && COMPOUND_COLOR_TYPES.has(selectedBlock.type) && (
                    <div className="sublist">
                      <div className="sublist-header">
                        <span>Element Colors</span>
                      </div>
                      {(
                        [
                          ['backgroundColor', 'Card Surface', activeTheme.surface],
                          ['borderColor', 'Border Stroke', activeTheme.border],
                          ['textColor', 'Text Color', activeTheme.textPrimary],
                          ['accentColor', 'Accent Color', activeTheme.accent],
                        ] as const
                      ).map(([colorKey, label, fallbackHex]) => {
                        const val = activeLayout[colorKey];
                        return (
                          <div key={colorKey} className="color-field">
                            <label htmlFor={`el-col-${colorKey}`}>
                              {label} {renderModeTag(`layout.${colorKey}`)}
                            </label>
                            <div className="color-control">
                              {val && (
                                <button
                                  type="button"
                                  className="ghost-sm-btn"
                                  onClick={() =>
                                    updateSelectedBlockLayout((l) => ({
                                      ...l,
                                      [colorKey]: undefined,
                                    }))
                                  }
                                >
                                  Theme
                                </button>
                              )}
                              <ColorPickerTrigger
                                id={`el-col-${colorKey}`}
                                value={val ?? fallbackHex}
                                onChange={(hex) =>
                                  updateSelectedBlockLayout((l) => ({
                                    ...l,
                                    [colorKey]: hex,
                                  }))
                                }
                                flowColors={activeFlowColors}
                                savedStyles={savedColorStyles}
                                onSaveStyle={onSaveColorStyle}
                                onDeleteStyle={onDeleteColorStyle}
                                ariaLabel={label}
                              />
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  )}
                </FigSection>

                {/* ELEMENT MOTION & ANIMATION (Design Tab) */}
                {renderElementMotionSection('design')}
              </>
            )}

            {/* CTA LABEL & COLORS */}
            {selection.kind === 'cta' && (
              <FigSection
                id="cta-button-colors"
                title={<>Button Colors</>}
              >
                <div className="color-field">
                  <label htmlFor="cta-bg">
                    Button Fill {renderModeTag('ctaStyle.backgroundColor')}
                  </label>
                  <div className="color-control">
                    {activeCta.backgroundColor && (
                      <button
                        type="button"
                        className="ghost-sm-btn"
                        onClick={() => updateCtaStyle((c) => ({ ...c, backgroundColor: undefined }))}
                      >
                        Theme
                      </button>
                    )}
                    <ColorPickerTrigger
                      id="cta-bg"
                      value={activeCta.backgroundColor ?? activeTheme.primary}
                      onChange={(hex) =>
                        updateCtaStyle((c) => ({ ...c, backgroundColor: hex }))
                      }
                      flowColors={activeFlowColors}
                      savedStyles={savedColorStyles}
                      onSaveStyle={onSaveColorStyle}
                      onDeleteStyle={onDeleteColorStyle}
                      ariaLabel="CTA button fill color"
                    />
                  </div>
                </div>
                <div className="color-field">
                  <label htmlFor="cta-fg">
                    Button Text Color {renderModeTag('ctaStyle.textColor')}
                  </label>
                  <div className="color-control">
                    {activeCta.textColor && (
                      <button
                        type="button"
                        className="ghost-sm-btn"
                        onClick={() => updateCtaStyle((c) => ({ ...c, textColor: undefined }))}
                      >
                        Theme
                      </button>
                    )}
                    <ColorPickerTrigger
                      id="cta-fg"
                      value={activeCta.textColor ?? activeTheme.primaryText}
                      onChange={(hex) => updateCtaStyle((c) => ({ ...c, textColor: hex }))}
                      flowColors={activeFlowColors}
                      savedStyles={savedColorStyles}
                      onSaveStyle={onSaveColorStyle}
                      onDeleteStyle={onDeleteColorStyle}
                      ariaLabel="CTA button text color"
                    />
                  </div>
                </div>
              </FigSection>
            )}

            {/* BLOCK-SPECIFIC CONTENT & TYPOGRAPHY EDITORS */}
            {selectedBlock && (
              <FigSection
                id="element"
                title={<>Element · <span className="code-badge" translate="no">{selectedShape ? shapeLabel(selectedShape.kind) : selectedBlock.type}</span></>}
              >

                {/* BADGE */}
                {selectedBlock.type === 'badge' && (
                  <>
                    <div className="color-field">
                      <label htmlFor="badge-fg">
                        Text Color {renderModeTag('textColor')}
                      </label>
                      <div className="color-control">
                        {selectedBlock.textColor && (
                          <button
                            type="button"
                            className="ghost-sm-btn"
                            onClick={() =>
                              updateSelectedBlock((b) =>
                                b.type === 'badge' ? { ...b, textColor: undefined } : b,
                              )
                            }
                          >
                            Theme
                          </button>
                        )}
                        <ColorPickerTrigger
                          id="badge-fg"
                          value={selectedBlock.textColor ?? activeTheme.accent}
                          onChange={(hex) =>
                            updateSelectedBlock((b) =>
                              b.type === 'badge' ? { ...b, textColor: hex } : b,
                            )
                          }
                          flowColors={activeFlowColors}
                          savedStyles={savedColorStyles}
                          onSaveStyle={onSaveColorStyle}
                          onDeleteStyle={onDeleteColorStyle}
                          ariaLabel="Badge text color"
                        />
                      </div>
                    </div>
                    <div className="color-field">
                      <label htmlFor="badge-bg">
                        Pill Fill {renderModeTag('bgColor')}
                      </label>
                      <div className="color-control">
                        {selectedBlock.bgColor && (
                          <button
                            type="button"
                            className="ghost-sm-btn"
                            onClick={() =>
                              updateSelectedBlock((b) =>
                                b.type === 'badge' ? { ...b, bgColor: undefined } : b,
                              )
                            }
                          >
                            Theme
                          </button>
                        )}
                        <ColorPickerTrigger
                          id="badge-bg"
                          value={selectedBlock.bgColor ?? activeTheme.surface}
                          onChange={(hex) =>
                            updateSelectedBlock((b) =>
                              b.type === 'badge' ? { ...b, bgColor: hex } : b,
                            )
                          }
                          flowColors={activeFlowColors}
                          savedStyles={savedColorStyles}
                          onSaveStyle={onSaveColorStyle}
                          onDeleteStyle={onDeleteColorStyle}
                          ariaLabel="Badge pill fill color"
                        />
                      </div>
                    </div>
                    <div className="color-field">
                      <label htmlFor="badge-bd">
                        Border Color {renderModeTag('borderColor')}
                      </label>
                      <div className="color-control">
                        {selectedBlock.borderColor && (
                          <button
                            type="button"
                            className="ghost-sm-btn"
                            onClick={() =>
                              updateSelectedBlock((b) =>
                                b.type === 'badge' ? { ...b, borderColor: undefined } : b,
                              )
                            }
                          >
                            Theme
                          </button>
                        )}
                        <ColorPickerTrigger
                          id="badge-bd"
                          value={selectedBlock.borderColor ?? activeTheme.border}
                          onChange={(hex) =>
                            updateSelectedBlock((b) =>
                              b.type === 'badge' ? { ...b, borderColor: hex } : b,
                            )
                          }
                          flowColors={activeFlowColors}
                          savedStyles={savedColorStyles}
                          onSaveStyle={onSaveColorStyle}
                          onDeleteStyle={onDeleteColorStyle}
                          ariaLabel="Badge border color"
                        />
                      </div>
                    </div>
                  </>
                )}

                {/* STANDALONE MEDIA */}
                {selectedBlock.type === 'media' && (
                  <>
                    <div className="sublist-header">
                      <span>Visual Asset {renderModeTag('media')}</span>
                    </div>
                    <label className="checkbox-chip">
                      <input
                        type="checkbox"
                        checked={selectedBlock.fullBleed ?? false}
                        onChange={(e) =>
                          updateSelectedBlock((b) =>
                            b.type === 'media' ? { ...b, fullBleed: e.target.checked } : b,
                          )
                        }
                      />
                      <span>Full-Bleed (Edge-to-Edge Width) {renderModeTag('fullBleed')}</span>
                    </label>
                    <MediaPicker
                      value={selectedBlock.media}
                      onChange={(next) => {
                        if (!next) return;
                        updateSelectedBlock((b) => (b.type === 'media' ? { ...b, media: next } : b));
                      }}
                      primaryColor={activeTheme.primary}
                      accentColor={activeTheme.accent}
                    />
                  </>
                )}

                {/* ICON BUTTON */}
                {selectedBlock.type === 'icon' && (
                  <>
                    <div className="field">
                      <label htmlFor="icon-act">
                        Action {renderModeTag('action')}
                      </label>
                      <select
                        id="icon-act"
                        value={selectedBlock.action}
                        onChange={(e) => {
                          const action = e.target.value as ElementAction;
                          updateSelectedBlock((b) =>
                            b.type === 'icon'
                              ? {
                                  ...b,
                                  action,
                                  permissionType:
                                    action === 'permission'
                                      ? b.permissionType ?? 'push'
                                      : b.permissionType,
                                  url:
                                    action === 'open_url'
                                      ? b.url ?? 'https://example.com'
                                      : b.url,
                                }
                              : b,
                          );
                        }}
                      >
                        {ELEMENT_ACTION_OPTIONS.map((opt) => (
                          <option key={opt.value} value={opt.value}>
                            {opt.label}
                          </option>
                        ))}
                      </select>
                    </div>

                    {selectedBlock.action === 'permission' && (
                      <div className="field">
                        <label htmlFor="icon-perm">Permission Type</label>
                        <select
                          id="icon-perm"
                          value={selectedBlock.permissionType ?? 'push'}
                          onChange={(e) =>
                            updateSelectedBlock((b) =>
                              b.type === 'icon'
                                ? {
                                    ...b,
                                    permissionType: e.target.value as 'push' | 'att' | 'location',
                                  }
                                : b,
                            )
                          }
                        >
                          <option value="push">Push Notifications</option>
                          <option value="att">iOS App Tracking (ATT)</option>
                          <option value="location">Location Access</option>
                        </select>
                      </div>
                    )}

                    {selectedBlock.action === 'open_url' && (
                      <div className="field">
                        <label htmlFor="icon-url">
                          Destination URL {renderModeTag('url')}
                        </label>
                        <input
                          id="icon-url"
                          type="url"
                          placeholder="https://yourapp.com/privacy"
                          value={selectedBlock.url ?? ''}
                          onChange={(e) =>
                            updateSelectedBlock((b) =>
                              b.type === 'icon'
                                ? { ...b, url: e.target.value.trim() || undefined }
                                : b,
                            )
                          }
                        />
                      </div>
                    )}

                    <div className="field">
                      <label>
                        Icon Glyph {renderModeTag('icon')}
                      </label>
                      <div className="icon-picker-grid" role="radiogroup" aria-label="Select icon">
                        {VECTOR_ICON_CATALOG.map((item) => {
                          const active = selectedBlock.icon === item.name;
                          return (
                            <button
                              key={item.name}
                              type="button"
                              role="radio"
                              aria-checked={active}
                              title={item.label}
                              aria-label={item.label}
                              className={`icon-pick-btn ${active ? 'active' : ''}`}
                              onClick={() =>
                                updateSelectedBlock((b) =>
                                  b.type === 'icon' ? { ...b, icon: item.name } : b,
                                )
                              }
                            >
                              <VectorIcon name={item.name} size={15} colorMode={colorMode} />
                            </button>
                          );
                        })}
                      </div>
                    </div>

                    <div className="fig-grid-2">
                      <div className="field">
                        <label htmlFor="icon-var">
                          Style {renderModeTag('variant')}
                        </label>
                        <select
                          id="icon-var"
                          value={selectedBlock.variant}
                          onChange={(e) =>
                            updateSelectedBlock((b) =>
                              b.type === 'icon'
                                ? {
                                    ...b,
                                    variant: e.target.value as
                                      | 'filled'
                                      | 'tinted'
                                      | 'outline'
                                      | 'ghost',
                                  }
                                : b,
                            )
                          }
                        >
                          <option value="tinted">Tinted</option>
                          <option value="filled">Filled</option>
                          <option value="outline">Outline</option>
                          <option value="ghost">Ghost</option>
                        </select>
                      </div>
                      <div className="field">
                        <label htmlFor="icon-shape">
                          Shape {renderModeTag('shape')}
                        </label>
                        <select
                          id="icon-shape"
                          value={selectedBlock.shape}
                          onChange={(e) =>
                            updateSelectedBlock((b) =>
                              b.type === 'icon'
                                ? {
                                    ...b,
                                    shape: e.target.value as 'circle' | 'rounded' | 'square',
                                  }
                                : b,
                            )
                          }
                        >
                          <option value="circle">Circle</option>
                          <option value="rounded">Rounded</option>
                          <option value="square">Square</option>
                        </select>
                      </div>
                    </div>

                    <div className="fig-grid-2">
                      <label className="fig-num-input">
                        <span>Icon px {renderModeTag('size')}</span>
                        <input
                          aria-label="Icon size in pixels"
                          type="number"
                          min={12}
                          max={56}
                          value={selectedBlock.size}
                          onChange={(e) =>
                            updateSelectedBlock((b) =>
                              b.type === 'icon'
                                ? { ...b, size: Math.max(12, Math.min(56, Number(e.target.value) || 18)) }
                                : b,
                            )
                          }
                        />
                      </label>
                      <label className="fig-num-input">
                        <span>Box px {renderModeTag('containerSize')}</span>
                        <input
                          aria-label="Icon button container size in pixels"
                          type="number"
                          min={28}
                          max={84}
                          value={selectedBlock.containerSize}
                          onChange={(e) =>
                            updateSelectedBlock((b) =>
                              b.type === 'icon'
                                ? {
                                    ...b,
                                    containerSize: Math.max(
                                      28,
                                      Math.min(84, Number(e.target.value) || 36),
                                    ),
                                  }
                                : b,
                            )
                          }
                        />
                      </label>
                    </div>

                    <label className="checkbox-chip">
                      <input
                        type="checkbox"
                        checked={selectedBlock.showLabel}
                        onChange={(e) =>
                          updateSelectedBlock((b) =>
                            b.type === 'icon'
                              ? {
                                  ...b,
                                  showLabel: e.target.checked,
                                  label: e.target.checked ? b.label || 'Action' : b.label,
                                }
                              : b,
                          )
                        }
                      />
                      <span>Show Text Label Beside Icon {renderModeTag('showLabel')}</span>
                    </label>

                    {selectedBlock.showLabel && (
                      <div className="field">
                        <label htmlFor="icon-lbl">
                          Label Text {renderModeTag('label')}
                        </label>
                        <input
                          id="icon-lbl"
                          autoComplete="off"
                          value={selectedBlock.label ?? ''}
                          onChange={(e) =>
                            updateSelectedBlock((b) =>
                              b.type === 'icon' ? { ...b, label: e.target.value } : b,
                            )
                          }
                        />
                      </div>
                    )}

                    <div className="color-field">
                      <label htmlFor="icon-fg">
                        Icon Color {renderModeTag('iconColor')}
                      </label>
                      <div className="color-control">
                        {selectedBlock.iconColor && (
                          <button
                            type="button"
                            className="ghost-sm-btn"
                            onClick={() =>
                              updateSelectedBlock((b) =>
                                b.type === 'icon' ? { ...b, iconColor: undefined } : b,
                              )
                            }
                          >
                            Theme
                          </button>
                        )}
                        <ColorPickerTrigger
                          id="icon-fg"
                          value={
                            selectedBlock.iconColor ??
                            (selectedBlock.variant === 'filled'
                              ? activeTheme.primaryText
                              : activeTheme.textPrimary)
                          }
                          onChange={(hex) =>
                            updateSelectedBlock((b) =>
                              b.type === 'icon' ? { ...b, iconColor: hex } : b,
                            )
                          }
                          flowColors={activeFlowColors}
                          savedStyles={savedColorStyles}
                          onSaveStyle={onSaveColorStyle}
                          onDeleteStyle={onDeleteColorStyle}
                          ariaLabel="Icon color"
                        />
                      </div>
                    </div>

                    <div className="color-field">
                      <label htmlFor="icon-bg">
                        Background Fill {renderModeTag('bgColor')}
                      </label>
                      <div className="color-control">
                        {selectedBlock.bgColor && (
                          <button
                            type="button"
                            className="ghost-sm-btn"
                            onClick={() =>
                              updateSelectedBlock((b) =>
                                b.type === 'icon' ? { ...b, bgColor: undefined } : b,
                              )
                            }
                          >
                            Theme
                          </button>
                        )}
                        <ColorPickerTrigger
                          id="icon-bg"
                          value={
                            selectedBlock.bgColor ??
                            (selectedBlock.variant === 'filled'
                              ? activeTheme.primary
                              : activeTheme.surface)
                          }
                          onChange={(hex) =>
                            updateSelectedBlock((b) =>
                              b.type === 'icon' ? { ...b, bgColor: hex } : b,
                            )
                          }
                          flowColors={activeFlowColors}
                          savedStyles={savedColorStyles}
                          onSaveStyle={onSaveColorStyle}
                          onDeleteStyle={onDeleteColorStyle}
                          ariaLabel="Icon background fill"
                        />
                      </div>
                    </div>

                    <div className="color-field">
                      <label htmlFor="icon-bd">
                        Border Color {renderModeTag('borderColor')}
                      </label>
                      <div className="color-control">
                        {selectedBlock.borderColor && (
                          <button
                            type="button"
                            className="ghost-sm-btn"
                            onClick={() =>
                              updateSelectedBlock((b) =>
                                b.type === 'icon' ? { ...b, borderColor: undefined } : b,
                              )
                            }
                          >
                            Theme
                          </button>
                        )}
                        <ColorPickerTrigger
                          id="icon-bd"
                          value={selectedBlock.borderColor ?? activeTheme.border}
                          onChange={(hex) =>
                            updateSelectedBlock((b) =>
                              b.type === 'icon' ? { ...b, borderColor: hex } : b,
                            )
                          }
                          flowColors={activeFlowColors}
                          savedStyles={savedColorStyles}
                          onSaveStyle={onSaveColorStyle}
                          onDeleteStyle={onDeleteColorStyle}
                          ariaLabel="Icon border color"
                        />
                      </div>
                    </div>
                  </>
                )}

                {/* TOGGLE SWITCH */}
                {selectedBlock.type === 'switch' && (
                  <>
                    <div className="field">
                      <label htmlFor="sw-act">
                        Switch Behavior {renderModeTag('action')}
                      </label>
                      <select
                        id="sw-act"
                        value={selectedBlock.action}
                        onChange={(e) => {
                          const action = e.target.value as SwitchAction;
                          updateSelectedBlock((b) =>
                            b.type === 'switch'
                              ? {
                                  ...b,
                                  action,
                                  answerKey:
                                    action === 'set_answer'
                                      ? b.answerKey || `pref_${b.id.slice(-4)}`
                                      : b.answerKey,
                                  permissionType:
                                    action === 'permission'
                                      ? b.permissionType ?? 'push'
                                      : b.permissionType,
                                }
                              : b,
                          );
                        }}
                      >
                        <option value="toggle_theme">Toggle Light / Dark Mode</option>
                        <option value="set_answer">Save Boolean Preference</option>
                        <option value="permission">OS Permission Toggle</option>
                      </select>
                    </div>

                    <div className="field">
                      <label htmlFor="sw-lbl">
                        Label {renderModeTag('label')}
                      </label>
                      <input
                        id="sw-lbl"
                        autoComplete="off"
                        value={selectedBlock.label}
                        onChange={(e) =>
                          updateSelectedBlock((b) =>
                            b.type === 'switch' ? { ...b, label: e.target.value } : b,
                          )
                        }
                      />
                    </div>

                    {!selectedBlock.compact && (
                      <div className="field">
                        <label htmlFor="sw-sub">
                          Subtitle {renderModeTag('subtitle')}
                        </label>
                        <input
                          id="sw-sub"
                          autoComplete="off"
                          placeholder="Optional helper copy…"
                          value={selectedBlock.subtitle ?? ''}
                          onChange={(e) =>
                            updateSelectedBlock((b) =>
                              b.type === 'switch'
                                ? { ...b, subtitle: e.target.value || undefined }
                                : b,
                            )
                          }
                        />
                      </div>
                    )}

                    <label className="checkbox-chip">
                      <input
                        type="checkbox"
                        checked={selectedBlock.compact}
                        onChange={(e) =>
                          updateSelectedBlock((b) =>
                            b.type === 'switch' ? { ...b, compact: e.target.checked } : b,
                          )
                        }
                      />
                      <span>Compact Pill Style (Ideal for Header) {renderModeTag('compact')}</span>
                    </label>

                    {selectedBlock.action === 'set_answer' && (
                      <>
                        <div className="field">
                          <label htmlFor="sw-key">Answer Key</label>
                          <input
                            id="sw-key"
                            autoComplete="off"
                            value={selectedBlock.answerKey ?? ''}
                            onChange={(e) =>
                              updateSelectedBlock((b) =>
                                b.type === 'switch' ? { ...b, answerKey: e.target.value || undefined } : b,
                              )
                            }
                          />
                        </div>
                        <label className="checkbox-chip">
                          <input
                            type="checkbox"
                            checked={selectedBlock.defaultChecked}
                            onChange={(e) =>
                              updateSelectedBlock((b) =>
                                b.type === 'switch'
                                  ? { ...b, defaultChecked: e.target.checked }
                                  : b,
                              )
                            }
                          />
                          <span>On by Default {renderModeTag('defaultChecked')}</span>
                        </label>
                      </>
                    )}

                    {selectedBlock.action === 'permission' && (
                      <div className="field">
                        <label htmlFor="sw-perm">Permission Type</label>
                        <select
                          id="sw-perm"
                          value={selectedBlock.permissionType ?? 'push'}
                          onChange={(e) =>
                            updateSelectedBlock((b) =>
                              b.type === 'switch'
                                ? {
                                    ...b,
                                    permissionType: e.target.value as 'push' | 'att' | 'location',
                                  }
                                : b,
                            )
                          }
                        >
                          <option value="push">Push Notifications</option>
                          <option value="att">iOS App Tracking (ATT)</option>
                          <option value="location">Location Access</option>
                        </select>
                      </div>
                    )}

                    {(
                      [
                        ['activeTrackColor', 'Active Track', activeTheme.primary],
                        ['inactiveTrackColor', 'Inactive Track', activeTheme.border],
                        ['thumbColor', 'Thumb Knob', activeTheme.primaryText],
                        ['bgColor', 'Card / Pill Fill', activeTheme.surface],
                        ['textColor', 'Text Color', activeTheme.textPrimary],
                      ] as const
                    ).map(([fieldKey, label, fallback]) => {
                      const val = selectedBlock[fieldKey];
                      return (
                        <div key={fieldKey} className="color-field">
                          <label htmlFor={`sw-${fieldKey}`}>
                            {label} {renderModeTag(fieldKey)}
                          </label>
                          <div className="color-control">
                            {val && (
                              <button
                                type="button"
                                className="ghost-sm-btn"
                                onClick={() =>
                                  updateSelectedBlock((b) =>
                                    b.type === 'switch' ? { ...b, [fieldKey]: undefined } : b,
                                  )
                                }
                              >
                                Theme
                              </button>
                            )}
                            <ColorPickerTrigger
                              id={`sw-${fieldKey}`}
                              value={val ?? fallback}
                              onChange={(hex) =>
                                updateSelectedBlock((b) =>
                                  b.type === 'switch' ? { ...b, [fieldKey]: hex } : b,
                                )
                              }
                              flowColors={activeFlowColors}
                              savedStyles={savedColorStyles}
                              onSaveStyle={onSaveColorStyle}
                              onDeleteStyle={onDeleteColorStyle}
                              ariaLabel={label}
                            />
                          </div>
                        </div>
                      );
                    })}
                  </>
                )}

                {/* ACTION BUTTON */}
                {selectedBlock.type === 'button' && (
                  <>
                    <div className="fig-grid-2">
                      <div className="field">
                        <label htmlFor="btn-var">
                          Style {renderModeTag('variant')}
                        </label>
                        <select
                          id="btn-var"
                          value={selectedBlock.variant}
                          onChange={(e) =>
                            updateSelectedBlock((b) =>
                              b.type === 'button'
                                ? { ...b, variant: e.target.value as 'primary' | 'secondary' | 'ghost' }
                                : b,
                            )
                          }
                        >
                          <option value="primary">Primary</option>
                          <option value="secondary">Secondary</option>
                          <option value="ghost">Ghost</option>
                        </select>
                      </div>
                      <div className="field">
                        <label htmlFor="btn-size">
                          Size {renderModeTag('size')}
                        </label>
                        <select
                          id="btn-size"
                          value={selectedBlock.size ?? (selectedBlockSlot === 'header' ? 'sm' : 'md')}
                          onChange={(e) =>
                            updateSelectedBlock((b) =>
                              b.type === 'button'
                                ? { ...b, size: e.target.value as 'sm' | 'md' | 'lg' }
                                : b,
                            )
                          }
                        >
                          <option value="sm">Small (Header)</option>
                          <option value="md">Medium</option>
                          <option value="lg">Large</option>
                        </select>
                      </div>
                    </div>

                    <div className="field">
                      <label htmlFor="btn-act">
                        Action {renderModeTag('action')}
                      </label>
                      <select
                        id="btn-act"
                        value={selectedBlock.action}
                        onChange={(e) => {
                          const action = e.target.value as ElementAction;
                          updateSelectedBlock((b) =>
                            b.type === 'button'
                              ? {
                                  ...b,
                                  action,
                                  permissionType:
                                    action === 'permission'
                                      ? b.permissionType ?? 'push'
                                      : b.permissionType,
                                  url:
                                    action === 'open_url'
                                      ? b.url ?? 'https://example.com'
                                      : b.url,
                                }
                              : b,
                          );
                        }}
                      >
                        {ELEMENT_ACTION_OPTIONS.map((opt) => (
                          <option key={opt.value} value={opt.value}>
                            {opt.label}
                          </option>
                        ))}
                      </select>
                    </div>

                    <div className="field">
                      <label htmlFor="btn-icon">
                        Leading Icon {renderModeTag('icon')}
                      </label>
                      <select
                        id="btn-icon"
                        value={selectedBlock.icon ?? ''}
                        onChange={(e) =>
                          updateSelectedBlock((b) =>
                            b.type === 'button'
                              ? {
                                  ...b,
                                  icon: (e.target.value || undefined) as VectorIconName | undefined,
                                }
                              : b,
                          )
                        }
                      >
                        <option value="">None</option>
                        {VECTOR_ICON_CATALOG.map((item) => (
                          <option key={item.name} value={item.name}>
                            {item.label}
                          </option>
                        ))}
                      </select>
                    </div>

                    {selectedBlock.action === 'permission' && (
                      <div className="field">
                        <label htmlFor="btn-perm">Permission Type</label>
                        <select
                          id="btn-perm"
                          value={selectedBlock.permissionType ?? 'push'}
                          onChange={(e) =>
                            updateSelectedBlock((b) =>
                              b.type === 'button'
                                ? {
                                    ...b,
                                    permissionType: e.target.value as 'push' | 'att' | 'location',
                                  }
                                : b,
                            )
                          }
                        >
                          <option value="push">Push Notifications</option>
                          <option value="att">iOS App Tracking (ATT)</option>
                          <option value="location">Location Access</option>
                        </select>
                      </div>
                    )}

                    {selectedBlock.action === 'open_url' && (
                      <div className="field">
                        <label htmlFor="btn-url">
                          Destination URL {renderModeTag('url')}
                        </label>
                        <input
                          id="btn-url"
                          type="url"
                          placeholder="https://yourapp.com/terms"
                          value={selectedBlock.url ?? ''}
                          onChange={(e) =>
                            updateSelectedBlock((b) =>
                              b.type === 'button'
                                ? { ...b, url: e.target.value.trim() || undefined }
                                : b,
                            )
                          }
                        />
                      </div>
                    )}

                    <div className="color-field">
                      <label htmlFor="btn-bg">
                        Button Fill {renderModeTag('bgColor')}
                      </label>
                      <div className="color-control">
                        {selectedBlock.bgColor && (
                          <button
                            type="button"
                            className="ghost-sm-btn"
                            onClick={() =>
                              updateSelectedBlock((b) =>
                                b.type === 'button' ? { ...b, bgColor: undefined } : b,
                              )
                            }
                          >
                            Theme
                          </button>
                        )}
                        <ColorPickerTrigger
                          id="btn-bg"
                          value={
                            selectedBlock.bgColor ??
                            (selectedBlock.variant === 'primary'
                              ? activeTheme.primary
                              : activeTheme.surface)
                          }
                          onChange={(hex) =>
                            updateSelectedBlock((b) =>
                              b.type === 'button' ? { ...b, bgColor: hex } : b,
                            )
                          }
                          flowColors={activeFlowColors}
                          savedStyles={savedColorStyles}
                          onSaveStyle={onSaveColorStyle}
                          onDeleteStyle={onDeleteColorStyle}
                          ariaLabel="Button fill color"
                        />
                      </div>
                    </div>
                    <div className="color-field">
                      <label htmlFor="btn-fg">
                        Text Color {renderModeTag('textColor')}
                      </label>
                      <div className="color-control">
                        {selectedBlock.textColor && (
                          <button
                            type="button"
                            className="ghost-sm-btn"
                            onClick={() =>
                              updateSelectedBlock((b) =>
                                b.type === 'button' ? { ...b, textColor: undefined } : b,
                              )
                            }
                          >
                            Theme
                          </button>
                        )}
                        <ColorPickerTrigger
                          id="btn-fg"
                          value={
                            selectedBlock.textColor ??
                            (selectedBlock.variant === 'primary'
                              ? activeTheme.primaryText
                              : activeTheme.textPrimary)
                          }
                          onChange={(hex) =>
                            updateSelectedBlock((b) =>
                              b.type === 'button' ? { ...b, textColor: hex } : b,
                            )
                          }
                          flowColors={activeFlowColors}
                          savedStyles={savedColorStyles}
                          onSaveStyle={onSaveColorStyle}
                          onDeleteStyle={onDeleteColorStyle}
                          ariaLabel="Button text color"
                        />
                      </div>
                    </div>
                    <div className="color-field">
                      <label htmlFor="btn-bd">
                        Border Color {renderModeTag('borderColor')}
                      </label>
                      <div className="color-control">
                        {selectedBlock.borderColor && (
                          <button
                            type="button"
                            className="ghost-sm-btn"
                            onClick={() =>
                              updateSelectedBlock((b) =>
                                b.type === 'button' ? { ...b, borderColor: undefined } : b,
                              )
                            }
                          >
                            Theme
                          </button>
                        )}
                        <ColorPickerTrigger
                          id="btn-bd"
                          value={selectedBlock.borderColor ?? activeTheme.border}
                          onChange={(hex) =>
                            updateSelectedBlock((b) =>
                              b.type === 'button' ? { ...b, borderColor: hex } : b,
                            )
                          }
                          flowColors={activeFlowColors}
                          savedStyles={savedColorStyles}
                          onSaveStyle={onSaveColorStyle}
                          onDeleteStyle={onDeleteColorStyle}
                          ariaLabel="Button border color"
                        />
                      </div>
                    </div>
                  </>
                )}

                {/* SPACER / DIVIDER */}
                {selectedBlock.type === 'spacer' && selectedBlock.shape && (
                  <ShapeFields
                    shape={selectedBlock.shape}
                    theme={activeTheme}
                    tag={renderModeTag('shape')}
                    onChange={(change) => updateSelectedBlock((b) => (b.type === 'spacer' && b.shape ? { ...b, shape: { ...b.shape, ...change } } : b))}
                  />
                )}
                {selectedBlock.type === 'spacer' && !selectedBlock.shape && (
                  <>
                    <div className="field">
                      <label htmlFor="sp-h">
                        Height (<span className="tabular">{selectedBlock.heightPx} px</span>){' '}
                        {renderModeTag('heightPx')}
                      </label>
                      <input
                        id="sp-h"
                        type="range"
                        min={4}
                        max={100}
                        value={selectedBlock.heightPx}
                        onChange={(e) =>
                          updateSelectedBlock((b) =>
                            b.type === 'spacer' ? { ...b, heightPx: Number(e.target.value) } : b,
                          )
                        }
                      />
                    </div>
                    <label className="checkbox-chip">
                      <input
                        type="checkbox"
                        checked={selectedBlock.showDivider}
                        onChange={(e) =>
                          updateSelectedBlock((b) =>
                            b.type === 'spacer' ? { ...b, showDivider: e.target.checked } : b,
                          )
                        }
                      />
                      <span>Show Hairline Divider {renderModeTag('showDivider')}</span>
                    </label>
                    {selectedBlock.showDivider && (
                      <div className="color-field">
                        <label htmlFor="sp-div-col">
                          Divider Color {renderModeTag('dividerColor')}
                        </label>
                        <div className="color-control">
                          {selectedBlock.dividerColor && (
                            <button
                              type="button"
                              className="ghost-sm-btn"
                              onClick={() =>
                                updateSelectedBlock((b) =>
                                  b.type === 'spacer' ? { ...b, dividerColor: undefined } : b,
                                )
                              }
                            >
                              Theme
                            </button>
                          )}
                          <ColorPickerTrigger
                            id="sp-div-col"
                            value={selectedBlock.dividerColor ?? activeTheme.border}
                            onChange={(hex) =>
                              updateSelectedBlock((b) =>
                                b.type === 'spacer' ? { ...b, dividerColor: hex } : b,
                              )
                            }
                            flowColors={activeFlowColors}
                            savedStyles={savedColorStyles}
                            onSaveStyle={onSaveColorStyle}
                            onDeleteStyle={onDeleteColorStyle}
                            ariaLabel="Divider color"
                          />
                        </div>
                      </div>
                    )}
                  </>
                )}

                {/* QUIZ SINGLE & MULTI (WITH SUBTITLE + OPTION SUBTITLES!) */}
                {(selectedBlock.type === 'quiz_single' || selectedBlock.type === 'quiz_multi') && (
                  <>
                    <div className="field">
                      <label htmlFor="quiz-key">Answer Key (for branching &amp; copy)</label>
                      <input
                        id="quiz-key"
                        autoComplete="off"
                        spellCheck={false}
                        value={selectedBlock.answerKey}
                        onChange={(e) =>
                          updateSelectedBlock((b) =>
                            b.type === 'quiz_single' || b.type === 'quiz_multi'
                              ? { ...b, answerKey: e.target.value }
                              : b,
                          )
                        }
                      />
                    </div>

                    <div className="field">
                      <label htmlFor="quiz-inline-q">Inline Question (optional)</label>
                      <input
                        id="quiz-inline-q"
                        autoComplete="off"
                        placeholder="Leave blank if using Heading layer…"
                        value={selectedBlock.question ?? ''}
                        onChange={(e) =>
                          updateSelectedBlock((b) =>
                            b.type === 'quiz_single' || b.type === 'quiz_multi'
                              ? { ...b, question: e.target.value || undefined }
                              : b,
                          )
                        }
                      />
                    </div>

                    <div className="field">
                      <label htmlFor="quiz-inline-sub">Inline Subtext (optional)</label>
                      <input
                        id="quiz-inline-sub"
                        autoComplete="off"
                        placeholder="Leave blank if using Subtext layer…"
                        value={selectedBlock.subtitle ?? ''}
                        onChange={(e) =>
                          updateSelectedBlock((b) =>
                            b.type === 'quiz_single' || b.type === 'quiz_multi'
                              ? { ...b, subtitle: e.target.value || undefined }
                              : b,
                          )
                        }
                      />
                    </div>

                    {selectedBlock.type === 'quiz_single' && (
                      <label className="checkbox-chip">
                        <input
                          type="checkbox"
                          checked={selectedBlock.autoAdvance}
                          onChange={(e) =>
                            updateSelectedBlock((b) =>
                              b.type === 'quiz_single'
                                ? { ...b, autoAdvance: e.target.checked }
                                : b,
                            )
                          }
                        />
                        <span>Auto-Advance on Tap</span>
                      </label>
                    )}

                    <div className="sublist">
                      <div className="sublist-header">
                        <span>Options ({selectedBlock.options.length})</span>
                        <button
                          type="button"
                          className="ghost-sm-btn"
                          onClick={() =>
                            updateSelectedBlock((b) => {
                              if (b.type !== 'quiz_single' && b.type !== 'quiz_multi') return b;
                              return {
                                ...b,
                                options: [
                                  ...b.options,
                                  {
                                    id: `opt_${Date.now().toString(36).slice(-3)}`,
                                    label: `Option ${b.options.length + 1}`,
                                    subtitle: '',
                                    emoji: '🌿',
                                  },
                                ],
                              };
                            })
                          }
                        >
                          <IconPlus size={12} /> Add Option
                        </button>
                      </div>

                      {selectedBlock.options.map((opt, idx) => (
                        <div key={opt.id} className="option-card-editor">
                          <div className="option-edit-row">
                            <input
                              aria-label={`Option ${idx + 1} emoji`}
                              className="emoji-input"
                              autoComplete="off"
                              value={opt.emoji ?? ''}
                              placeholder="🌿"
                              onChange={(e) =>
                                updateSelectedBlock((b) => {
                                  if (b.type !== 'quiz_single' && b.type !== 'quiz_multi') return b;
                                  return {
                                    ...b,
                                    options: b.options.map((o, i) =>
                                      i === idx ? { ...o, emoji: e.target.value || undefined } : o,
                                    ),
                                  };
                                })
                              }
                            />
                            <input
                              aria-label={`Option ${idx + 1} label`}
                              autoComplete="off"
                              placeholder="Option title…"
                              value={opt.label}
                              onChange={(e) =>
                                updateSelectedBlock((b) => {
                                  if (b.type !== 'quiz_single' && b.type !== 'quiz_multi') return b;
                                  return {
                                    ...b,
                                    options: b.options.map((o, i) =>
                                      i === idx ? { ...o, label: e.target.value } : o,
                                    ),
                                  };
                                })
                              }
                            />
                            {selectedBlock.options.length > 2 && (
                              <button
                                type="button"
                                className="icon-btn danger"
                                aria-label={`Remove option ${opt.label}`}
                                onClick={() =>
                                  updateSelectedBlock((b) => {
                                    if (b.type !== 'quiz_single' && b.type !== 'quiz_multi') return b;
                                    return {
                                      ...b,
                                      options: b.options.filter((_, i) => i !== idx),
                                    };
                                  })
                                }
                              >
                                <IconTrash size={12} />
                              </button>
                            )}
                          </div>
                          <input
                            aria-label={`Option ${idx + 1} subtext`}
                            className="option-sub-input"
                            autoComplete="off"
                            placeholder="Optional subtext description…"
                            value={opt.subtitle ?? ''}
                            onChange={(e) =>
                              updateSelectedBlock((b) => {
                                if (b.type !== 'quiz_single' && b.type !== 'quiz_multi') return b;
                                return {
                                  ...b,
                                  options: b.options.map((o, i) =>
                                    i === idx ? { ...o, subtitle: e.target.value || undefined } : o,
                                  ),
                                };
                              })
                            }
                          />
                          <div className="quick-emoji-strip" role="group" aria-label={`Quick emoji for option ${idx + 1}`}>
                            {['🚀', '🌿', '🎯', '📚', '🔥', '✨', '🌙', '📱', '💬', '☕️'].map((em) => (
                              <button
                                key={em}
                                type="button"
                                className={`qe-btn ${opt.emoji === em ? 'active' : ''}`}
                                aria-label={`Use ${em}`}
                                onClick={() =>
                                  updateSelectedBlock((b) => {
                                    if (b.type !== 'quiz_single' && b.type !== 'quiz_multi') return b;
                                    return {
                                      ...b,
                                      options: b.options.map((o, i) =>
                                        i === idx ? { ...o, emoji: em } : o,
                                      ),
                                    };
                                  })
                                }
                              >
                                {em}
                              </button>
                            ))}
                          </div>
                        </div>
                      ))}
                    </div>
                  </>
                )}

                {/* TEXT INPUT */}
                {selectedBlock.type === 'text_input' && (
                  <>
                    <div className="field">
                      <label htmlFor="ti-key">Answer Key</label>
                      <input
                        id="ti-key"
                        autoComplete="off"
                        spellCheck={false}
                        value={selectedBlock.answerKey}
                        onChange={(e) =>
                          updateSelectedBlock((b) =>
                            b.type === 'text_input' ? { ...b, answerKey: e.target.value } : b,
                          )
                        }
                      />
                    </div>
                    <div className="field">
                      <label htmlFor="ti-ph">Placeholder</label>
                      <input
                        id="ti-ph"
                        autoComplete="off"
                        value={selectedBlock.placeholder}
                        onChange={(e) =>
                          updateSelectedBlock((b) =>
                            b.type === 'text_input' ? { ...b, placeholder: e.target.value } : b,
                          )
                        }
                      />
                    </div>
                    <label className="checkbox-chip">
                      <input
                        type="checkbox"
                        checked={selectedBlock.required}
                        onChange={(e) =>
                          updateSelectedBlock((b) =>
                            b.type === 'text_input' ? { ...b, required: e.target.checked } : b,
                          )
                        }
                      />
                      <span>Required before continuing</span>
                    </label>
                  </>
                )}

                {/* SOCIAL PROOF (FULL TESTIMONIAL CRUD) */}
                {selectedBlock.type === 'social_proof' && (
                  <>
                    <div className="fig-grid-2">
                      <div className="field">
                        <label htmlFor="sp-r">Rating</label>
                        <input
                          id="sp-r"
                          type="number"
                          min={1}
                          max={5}
                          step={0.1}
                          value={selectedBlock.rating}
                          onChange={(e) =>
                            updateSelectedBlock((b) =>
                              b.type === 'social_proof'
                                ? { ...b, rating: Math.min(5, Math.max(1, Number(e.target.value) || 4.9)) }
                                : b,
                            )
                          }
                        />
                      </div>
                      <div className="field">
                        <label htmlFor="sp-c">Review Count</label>
                        <input
                          id="sp-c"
                          autoComplete="off"
                          value={selectedBlock.ratingCountLabel}
                          onChange={(e) =>
                            updateSelectedBlock((b) =>
                              b.type === 'social_proof'
                                ? { ...b, ratingCountLabel: e.target.value }
                                : b,
                            )
                          }
                        />
                      </div>
                    </div>

                    <div className="sublist">
                      <div className="sublist-header">
                        <span>Testimonials ({selectedBlock.testimonials.length})</span>
                        {selectedBlock.testimonials.length < 4 && (
                          <button
                            type="button"
                            className="ghost-sm-btn"
                            onClick={() =>
                              updateSelectedBlock((b) =>
                                b.type === 'social_proof'
                                  ? {
                                      ...b,
                                      testimonials: [
                                        ...b.testimonials,
                                        { author: 'New Member', role: 'User', quote: 'Awesome app!' },
                                      ],
                                    }
                                  : b,
                              )
                            }
                          >
                            <IconPlus size={12} /> Add
                          </button>
                        )}
                      </div>
                      {selectedBlock.testimonials.map((tItem, idx) => (
                        <div key={idx} className="option-card-editor">
                          <div className="card-editor-top">
                            <div className="fig-grid-2" style={{ flex: 1 }}>
                              <input
                                aria-label={`Testimonial ${idx + 1} author`}
                                autoComplete="off"
                                placeholder="Author…"
                                value={tItem.author}
                                onChange={(e) =>
                                  updateSelectedBlock((b) =>
                                    b.type === 'social_proof'
                                      ? {
                                          ...b,
                                          testimonials: b.testimonials.map((item, i) =>
                                            i === idx ? { ...item, author: e.target.value } : item,
                                          ),
                                        }
                                      : b,
                                  )
                                }
                              />
                              <input
                                aria-label={`Testimonial ${idx + 1} role`}
                                autoComplete="off"
                                placeholder="Role…"
                                value={tItem.role ?? ''}
                                onChange={(e) =>
                                  updateSelectedBlock((b) =>
                                    b.type === 'social_proof'
                                      ? {
                                          ...b,
                                          testimonials: b.testimonials.map((item, i) =>
                                            i === idx ? { ...item, role: e.target.value || undefined } : item,
                                          ),
                                        }
                                      : b,
                                  )
                                }
                              />
                            </div>
                            {selectedBlock.testimonials.length > 1 && (
                              <button
                                type="button"
                                className="icon-btn danger"
                                aria-label={`Delete testimonial ${idx + 1}`}
                                onClick={() =>
                                  updateSelectedBlock((b) =>
                                    b.type === 'social_proof'
                                      ? {
                                          ...b,
                                          testimonials: b.testimonials.filter((_, i) => i !== idx),
                                        }
                                      : b,
                                  )
                                }
                              >
                                <IconTrash size={12} />
                              </button>
                            )}
                          </div>
                          <textarea
                            aria-label={`Testimonial ${idx + 1} quote`}
                            rows={2}
                            value={tItem.quote}
                            onChange={(e) =>
                              updateSelectedBlock((b) =>
                                b.type === 'social_proof'
                                  ? {
                                      ...b,
                                      testimonials: b.testimonials.map((item, i) =>
                                        i === idx ? { ...item, quote: e.target.value } : item,
                                      ),
                                    }
                                  : b,
                              )
                            }
                          />
                        </div>
                      ))}
                    </div>
                  </>
                )}

                {/* FEATURE LIST (FULL ITEM CRUD) */}
                {selectedBlock.type === 'feature_list' && (
                  <div className="sublist">
                    <div className="sublist-header">
                      <span>Items ({selectedBlock.items.length})</span>
                      {selectedBlock.items.length < 6 && (
                        <button
                          type="button"
                          className="ghost-sm-btn"
                          onClick={() =>
                            updateSelectedBlock((b) =>
                              b.type === 'feature_list'
                                ? {
                                    ...b,
                                    items: [
                                      ...b.items,
                                      {
                                        id: `f_${Date.now().toString(36).slice(-3)}`,
                                        icon: '✦',
                                        title: 'New Benefit',
                                        description: 'Short detail…',
                                      },
                                    ],
                                  }
                                : b,
                            )
                          }
                        >
                          <IconPlus size={12} /> Add
                        </button>
                      )}
                    </div>
                    {selectedBlock.items.map((item, idx) => (
                      <div key={item.id} className="option-card-editor">
                        <div className="option-edit-row">
                          <input
                            aria-label={`Feature ${idx + 1} icon`}
                            className="emoji-input"
                            autoComplete="off"
                            value={item.icon}
                            onChange={(e) =>
                              updateSelectedBlock((b) =>
                                b.type === 'feature_list'
                                  ? {
                                      ...b,
                                      items: b.items.map((it, i) =>
                                        i === idx ? { ...it, icon: e.target.value } : it,
                                      ),
                                    }
                                  : b,
                              )
                            }
                          />
                          <input
                            aria-label={`Feature ${idx + 1} title`}
                            autoComplete="off"
                            value={item.title}
                            onChange={(e) =>
                              updateSelectedBlock((b) =>
                                b.type === 'feature_list'
                                  ? {
                                      ...b,
                                      items: b.items.map((it, i) =>
                                        i === idx ? { ...it, title: e.target.value } : it,
                                      ),
                                    }
                                  : b,
                              )
                            }
                          />
                          {selectedBlock.items.length > 1 && (
                            <button
                              type="button"
                              className="icon-btn danger"
                              aria-label={`Delete feature ${item.title}`}
                              onClick={() =>
                                updateSelectedBlock((b) =>
                                  b.type === 'feature_list'
                                    ? { ...b, items: b.items.filter((_, i) => i !== idx) }
                                    : b,
                                )
                              }
                            >
                              <IconTrash size={12} />
                            </button>
                          )}
                        </div>
                        <input
                          aria-label={`Feature ${idx + 1} description`}
                          className="option-sub-input"
                          autoComplete="off"
                          placeholder="Benefit description…"
                          value={item.description ?? ''}
                          onChange={(e) =>
                            updateSelectedBlock((b) =>
                              b.type === 'feature_list'
                                ? {
                                    ...b,
                                    items: b.items.map((it, i) =>
                                      i === idx
                                        ? { ...it, description: e.target.value || undefined }
                                        : it,
                                    ),
                                  }
                                : b,
                            )
                          }
                        />
                      </div>
                    ))}
                  </div>
                )}

                {/* COMPARISON (FULL ROW CRUD) */}
                {selectedBlock.type === 'comparison' && (
                  <>
                    <div className="fig-grid-2">
                      <div className="field">
                        <label htmlFor="cmp-b">Before Label</label>
                        <input
                          id="cmp-b"
                          autoComplete="off"
                          value={selectedBlock.beforeLabel}
                          onChange={(e) =>
                            updateSelectedBlock((b) =>
                              b.type === 'comparison' ? { ...b, beforeLabel: e.target.value } : b,
                            )
                          }
                        />
                      </div>
                      <div className="field">
                        <label htmlFor="cmp-a">After Label</label>
                        <input
                          id="cmp-a"
                          autoComplete="off"
                          value={selectedBlock.afterLabel}
                          onChange={(e) =>
                            updateSelectedBlock((b) =>
                              b.type === 'comparison' ? { ...b, afterLabel: e.target.value } : b,
                            )
                          }
                        />
                      </div>
                    </div>
                    <div className="sublist">
                      <div className="sublist-header">
                        <span>Rows ({selectedBlock.rows.length})</span>
                        {selectedBlock.rows.length < 5 && (
                          <button
                            type="button"
                            className="ghost-sm-btn"
                            onClick={() =>
                              updateSelectedBlock((b) =>
                                b.type === 'comparison'
                                  ? {
                                      ...b,
                                      rows: [
                                        ...b.rows,
                                        {
                                          id: `c_${Date.now().toString(36).slice(-3)}`,
                                          metric: 'New Metric',
                                          before: 'Low',
                                          after: 'High',
                                        },
                                      ],
                                    }
                                  : b,
                              )
                            }
                          >
                            <IconPlus size={12} /> Row
                          </button>
                        )}
                      </div>
                      {selectedBlock.rows.map((row, idx) => (
                        <div key={row.id} className="option-card-editor">
                          <div className="card-editor-top">
                            <input
                              aria-label={`Row ${idx + 1} metric`}
                              autoComplete="off"
                              value={row.metric}
                              onChange={(e) =>
                                updateSelectedBlock((b) =>
                                  b.type === 'comparison'
                                    ? {
                                        ...b,
                                        rows: b.rows.map((r, i) =>
                                          i === idx ? { ...r, metric: e.target.value } : r,
                                        ),
                                      }
                                    : b,
                                )
                              }
                            />
                            {selectedBlock.rows.length > 2 && (
                              <button
                                type="button"
                                className="icon-btn danger"
                                aria-label={`Delete comparison row ${idx + 1}`}
                                onClick={() =>
                                  updateSelectedBlock((b) =>
                                    b.type === 'comparison'
                                      ? { ...b, rows: b.rows.filter((_, i) => i !== idx) }
                                      : b,
                                  )
                                }
                              >
                                <IconTrash size={12} />
                              </button>
                            )}
                          </div>
                          <div className="fig-grid-2">
                            <input
                              aria-label={`Row ${idx + 1} before`}
                              autoComplete="off"
                              value={row.before}
                              onChange={(e) =>
                                updateSelectedBlock((b) =>
                                  b.type === 'comparison'
                                    ? {
                                        ...b,
                                        rows: b.rows.map((r, i) =>
                                          i === idx ? { ...r, before: e.target.value } : r,
                                        ),
                                      }
                                    : b,
                                )
                              }
                            />
                            <input
                              aria-label={`Row ${idx + 1} after`}
                              autoComplete="off"
                              value={row.after}
                              onChange={(e) =>
                                updateSelectedBlock((b) =>
                                  b.type === 'comparison'
                                    ? {
                                        ...b,
                                        rows: b.rows.map((r, i) =>
                                          i === idx ? { ...r, after: e.target.value } : r,
                                        ),
                                      }
                                    : b,
                                )
                              }
                            />
                          </div>
                        </div>
                      ))}
                    </div>
                  </>
                )}

                {/* LOADER (STEPS CRUD + DURATION) */}
                {selectedBlock.type === 'loader' && (
                  <>
                    <div className="field">
                      <label htmlFor="ld-dur">
                        Duration (<span className="tabular">{selectedBlock.durationMs} ms</span>)
                      </label>
                      <input
                        id="ld-dur"
                        type="range"
                        min={1200}
                        max={8000}
                        step={200}
                        value={selectedBlock.durationMs}
                        onChange={(e) =>
                          updateSelectedBlock((b) =>
                            b.type === 'loader' ? { ...b, durationMs: Number(e.target.value) } : b,
                          )
                        }
                      />
                    </div>
                    <div className="sublist">
                      <div className="sublist-header">
                        <span>Checklist Steps ({selectedBlock.steps.length})</span>
                        {selectedBlock.steps.length < 6 && (
                          <button
                            type="button"
                            className="ghost-sm-btn"
                            onClick={() =>
                              updateSelectedBlock((b) =>
                                b.type === 'loader'
                                  ? { ...b, steps: [...b.steps, 'Finalizing preferences'] }
                                  : b,
                              )
                            }
                          >
                            <IconPlus size={12} /> Step
                          </button>
                        )}
                      </div>
                      {selectedBlock.steps.map((step, idx) => (
                        <div key={idx} className="step-edit-row">
                          <input
                            aria-label={`Loader step ${idx + 1}`}
                            autoComplete="off"
                            value={step}
                            onChange={(e) =>
                              updateSelectedBlock((b) =>
                                b.type === 'loader'
                                  ? {
                                      ...b,
                                      steps: b.steps.map((s, i) => (i === idx ? e.target.value : s)),
                                    }
                                  : b,
                              )
                            }
                          />
                          {selectedBlock.steps.length > 2 && (
                            <button
                              type="button"
                              className="icon-btn danger"
                              aria-label={`Remove step ${idx + 1}`}
                              onClick={() =>
                                updateSelectedBlock((b) =>
                                  b.type === 'loader'
                                    ? { ...b, steps: b.steps.filter((_, i) => i !== idx) }
                                    : b,
                                )
                              }
                            >
                              <IconTrash size={12} />
                            </button>
                          )}
                        </div>
                      ))}
                    </div>
                  </>
                )}

                {/* PERMISSION */}
                {selectedBlock.type === 'permission' && (
                  <>
                    <div className="field">
                      <label htmlFor="perm-kind">System Permission</label>
                      <select
                        id="perm-kind"
                        value={selectedBlock.permissionType}
                        onChange={(e) =>
                          updateSelectedBlock((b) =>
                            b.type === 'permission'
                              ? { ...b, permissionType: e.target.value as 'push' | 'att' | 'location' }
                              : b,
                          )
                        }
                      >
                        <option value="push">Push Notifications</option>
                        <option value="att">iOS App Tracking (ATT)</option>
                        <option value="location">Location Access</option>
                      </select>
                    </div>
                    <div className="fig-grid-2">
                      <div className="field">
                        <label htmlFor="perm-allow">Allow Label</label>
                        <input
                          id="perm-allow"
                          autoComplete="off"
                          value={selectedBlock.allowLabel}
                          onChange={(e) =>
                            updateSelectedBlock((b) =>
                              b.type === 'permission' ? { ...b, allowLabel: e.target.value } : b,
                            )
                          }
                        />
                      </div>
                      <div className="field">
                        <label htmlFor="perm-skip">Skip Label</label>
                        <input
                          id="perm-skip"
                          autoComplete="off"
                          value={selectedBlock.skipLabel}
                          onChange={(e) =>
                            updateSelectedBlock((b) =>
                              b.type === 'permission' ? { ...b, skipLabel: e.target.value } : b,
                            )
                          }
                        />
                      </div>
                    </div>
                  </>
                )}

                {/* Legacy trial timeline: still editable so older flows keep working; no longer offered in Add menus */}
                {selectedBlock.type === 'paywall_handoff' && (
                  <>
                    <p className="mode-scope-hint">
                      Legacy element. Older flows keep it, but new flows can&apos;t add it.
                    </p>
                    <div className="field">
                      <label htmlFor="pw-off">Offering / Placement Key</label>
                      <input
                        id="pw-off"
                        autoComplete="off"
                        spellCheck={false}
                        value={selectedBlock.offeringKey}
                        onChange={(e) =>
                          updateSelectedBlock((b) =>
                            b.type === 'paywall_handoff' ? { ...b, offeringKey: e.target.value } : b,
                          )
                        }
                      />
                    </div>
                    <div className="sublist">
                      <div className="sublist-header">
                        <span>Timeline ({selectedBlock.timeline.length})</span>
                        {selectedBlock.timeline.length < 4 && (
                          <button
                            type="button"
                            className="ghost-sm-btn"
                            onClick={() =>
                              updateSelectedBlock((b) =>
                                b.type === 'paywall_handoff'
                                  ? {
                                      ...b,
                                      timeline: [
                                        ...b.timeline,
                                        {
                                          id: `t_${Date.now().toString(36).slice(-3)}`,
                                          day: 'Day 14',
                                          title: 'Milestone',
                                          subtitle: 'Review your progress.',
                                        },
                                      ],
                                    }
                                  : b,
                              )
                            }
                          >
                            <IconPlus size={12} /> Step
                          </button>
                        )}
                      </div>
                      {selectedBlock.timeline.map((step, idx) => (
                        <div key={step.id} className="option-card-editor">
                          <div className="card-editor-top">
                            <div className="fig-grid-2" style={{ flex: 1 }}>
                              <input
                                aria-label={`Timeline ${idx + 1} day`}
                                autoComplete="off"
                                value={step.day}
                                onChange={(e) =>
                                  updateSelectedBlock((b) =>
                                    b.type === 'paywall_handoff'
                                      ? {
                                          ...b,
                                          timeline: b.timeline.map((t, i) =>
                                            i === idx ? { ...t, day: e.target.value } : t,
                                          ),
                                        }
                                      : b,
                                  )
                                }
                              />
                              <input
                                aria-label={`Timeline ${idx + 1} title`}
                                autoComplete="off"
                                value={step.title}
                                onChange={(e) =>
                                  updateSelectedBlock((b) =>
                                    b.type === 'paywall_handoff'
                                      ? {
                                          ...b,
                                          timeline: b.timeline.map((t, i) =>
                                            i === idx ? { ...t, title: e.target.value } : t,
                                          ),
                                        }
                                      : b,
                                  )
                                }
                              />
                            </div>
                            {selectedBlock.timeline.length > 2 && (
                              <button
                                type="button"
                                className="icon-btn danger"
                                aria-label={`Delete timeline step ${idx + 1}`}
                                onClick={() =>
                                  updateSelectedBlock((b) =>
                                    b.type === 'paywall_handoff'
                                      ? { ...b, timeline: b.timeline.filter((_, i) => i !== idx) }
                                      : b,
                                  )
                                }
                              >
                                <IconTrash size={12} />
                              </button>
                            )}
                          </div>
                          <input
                            aria-label={`Timeline ${idx + 1} subtitle`}
                            className="option-sub-input"
                            autoComplete="off"
                            value={step.subtitle}
                            onChange={(e) =>
                              updateSelectedBlock((b) =>
                                b.type === 'paywall_handoff'
                                  ? {
                                      ...b,
                                      timeline: b.timeline.map((t, i) =>
                                        i === idx ? { ...t, subtitle: e.target.value } : t,
                                      ),
                                    }
                                  : b,
                              )
                            }
                          />
                        </div>
                      ))}
                    </div>
                  </>
                )}

                {/* LEGACY HERO / MEDIA SHOWCASE */}
                {selectedBlock.type === 'hero' && (
                  <>
                    <div className="field">
                      <label htmlFor="legacy-ht">Headline</label>
                      <input
                        id="legacy-ht"
                        autoComplete="off"
                        value={selectedBlock.title}
                        onChange={(e) =>
                          updateSelectedBlock((b) =>
                            b.type === 'hero' ? { ...b, title: e.target.value } : b,
                          )
                        }
                      />
                    </div>
                    <div className="field">
                      <label htmlFor="legacy-hs">Subtitle</label>
                      <textarea
                        id="legacy-hs"
                        rows={2}
                        value={selectedBlock.subtitle ?? ''}
                        onChange={(e) =>
                          updateSelectedBlock((b) =>
                            b.type === 'hero'
                              ? { ...b, subtitle: e.target.value || undefined }
                              : b,
                          )
                        }
                      />
                    </div>
                  </>
                )}

                <BlockLookFields block={selectedBlock} onEdit={updateSelectedBlock} tag={renderModeTag} />
              </FigSection>
            )}

            {/* SELECTION COLORS (Figma-style in-place color swaps for the active screen/element) */}
            {selectionColors.length > 0 && (
              <FigSection
                id="selection-colors"
                title={
                  <>
                    Selection colors <span className="count-badge tabular">{selectionColors.length}</span>
                  </>
                }
              >
                <div className="sel-colors-list">
                  {selectionColors.map((group) => (
                    <div key={group.color} className="sel-color-row">
                      <div className="sel-color-meta">
                        <span className="sel-color-labels" title={group.labels.join(', ')}>
                          {group.labels.slice(0, 2).join(', ')}
                          {group.labels.length > 2 ? ` +${group.labels.length - 2}` : ''}
                          {group.count > 1 ? ` (${group.count})` : ''}
                        </span>
                      </div>
                      <ColorPickerTrigger
                        value={group.color}
                        onChange={(nextHex) =>
                          onUpdateScreen((s) =>
                            replaceSelectionColor(s, selection, activeTheme, group.color, nextHex),
                          )
                        }
                        flowColors={activeFlowColors}
                        savedStyles={savedColorStyles}
                        onSaveStyle={onSaveColorStyle}
                        onDeleteStyle={onDeleteColorStyle}
                        ariaLabel={`Replace selection color ${group.color}`}
                      />
                    </div>
                  ))}
                </div>
              </FigSection>
            )}
          </div>
        )}

        {/* PROTOTYPE TAB */}
        {tab === 'prototype' && (
          <div className="field-stack">
            <FigSection
              id="screen-transition-animation"
              title={<>Screen Transition Animation</>}
              actions={
                <>
                  {onReplayAnimations && (
                    <button
                      type="button"
                      className="ghost-sm-btn"
                      title="Replay screen and element animations"
                      onClick={onReplayAnimations}
                    >
                      <IconPlay size={10} /> Replay
                    </button>
                  )}
                </>
              }
            >
              <div className="fig-grid-2">
                <div className="field">
                  <label htmlFor="anim-type">Transition</label>
                  <select
                    id="anim-type"
                    value={screen.animation?.transition ?? 'slide_left'}
                    onChange={(e) =>
                      onUpdateScreen((s) => ({
                        ...s,
                        animation: {
                          ...(s.animation ?? {
                            transition: 'slide_left',
                            durationMs: 260,
                            easing: 'ease_out',
                          }),
                          transition: e.target.value as
                            | 'slide_left'
                            | 'slide_up'
                            | 'fade'
                            | 'scale'
                            | 'none',
                        },
                      }))
                    }
                  >
                    <option value="slide_left">Slide Left</option>
                    <option value="slide_up">Slide Up</option>
                    <option value="fade">Smooth Fade</option>
                    <option value="scale">Scale In</option>
                    <option value="none">Instant (None)</option>
                  </select>
                </div>

                <label className="fig-num-input self-end">
                  <span>ms</span>
                  <input
                    aria-label="Animation duration in milliseconds"
                    type="number"
                    min={80}
                    max={1000}
                    step={20}
                    value={screen.animation?.durationMs ?? 260}
                    onChange={(e) =>
                      onUpdateScreen((s) => ({
                        ...s,
                        animation: {
                          ...(s.animation ?? {
                            transition: 'slide_left',
                            durationMs: 260,
                            easing: 'ease_out',
                          }),
                          durationMs: Math.max(80, Math.min(1000, Number(e.target.value) || 260)),
                        },
                      }))
                    }
                  />
                </label>
              </div>
              <div className="field">
                <label htmlFor="anim-easing">Screen Easing</label>
                <select
                  id="anim-easing"
                  value={screen.animation?.easing ?? 'ease_out'}
                  onChange={(e) =>
                    onUpdateScreen((s) => ({
                      ...s,
                      animation: {
                        ...(s.animation ?? {
                          transition: 'slide_left',
                          durationMs: 260,
                          easing: 'ease_out',
                        }),
                        easing: e.target.value as 'ease_out' | 'spring' | 'linear',
                      },
                    }))
                  }
                >
                  <option value="ease_out">Ease Out</option>
                  <option value="spring">Spring</option>
                  <option value="linear">Linear</option>
                </select>
              </div>
            </FigSection>

            {/* SELECTED ELEMENT MOTION EDITOR IN PROTOTYPE TAB */}
            {renderElementMotionSection('proto')}

            {/* SCREEN MOTION TIMELINE & 1-CLICK AUTO-STAGGER */}
            <FigSection
              id="element-motion-timeline"
              title={<>Element Motion Timeline</>}
              actions={
                <>
                  <button
                    type="button"
                    className="ghost-sm-btn"
                    title="Automatically stagger entrance animations across all elements on this screen"
                    onClick={applyAutoStaggerToScreen}
                  >
                    ✦ Auto-Stagger
                  </button>
                </>
              }
            >
              <div className="motion-timeline-list">
                {screen.blocks.map((blk) => {
                  const isSel = selection.kind === 'block' && selection.blockId === blk.id;
                  const anim = blk.layout?.animation;
                  const hasAnim =
                    Boolean(anim) &&
                    (anim!.entrance !== 'none' ||
                      anim!.loop !== 'none' ||
                      anim!.tapEffect !== 'none');
                  return (
                    <button
                      key={blk.id}
                      type="button"
                      className={`motion-timeline-row ${isSel ? 'selected' : ''}`}
                      onClick={() => onSelectTarget({ kind: 'block', blockId: blk.id })}
                    >
                      <span className="motion-tl-name">{getBlockDisplayName(blk)}</span>
                      <span className={`motion-tl-badge ${hasAnim ? 'active' : ''}`}>
                        {summarizeElementAnimation(anim)}
                      </span>
                    </button>
                  );
                })}
                {!screen.hideCta && (
                  <button
                    type="button"
                    className={`motion-timeline-row ${selection.kind === 'cta' ? 'selected' : ''}`}
                    onClick={() => onSelectTarget({ kind: 'cta' })}
                  >
                    <span className="motion-tl-name">Footer CTA · {screen.ctaLabel}</span>
                    <span
                      className={`motion-tl-badge ${
                        screen.ctaStyle?.animation &&
                        (screen.ctaStyle.animation.entrance !== 'none' ||
                          screen.ctaStyle.animation.loop !== 'none' ||
                          screen.ctaStyle.animation.tapEffect !== 'none')
                          ? 'active'
                          : ''
                      }`}
                    >
                      {summarizeElementAnimation(screen.ctaStyle?.animation)}
                    </span>
                  </button>
                )}
              </div>
            </FigSection>

            <FigSection id="interactions" title={<>Interactions ({rawScreen.interactions?.length ?? 0})</>}>
              <InteractionFields
                flow={flow}
                screen={rawScreen}
                tapId={selectedBlock?.id}
                onChange={(interactions) => onUpdateScreen((s) => ({ ...s, interactions }))}
                onPlay={onPlayInteraction}
              />
            </FigSection>

            <FigSection
              id="branching-rules"
              title={<>Branching Rules ({screen.next.length})</>}
              actions={
                <>
                  <button
                    type="button"
                    className="ghost-sm-btn"
                    onClick={() => {
                      const newRule: TransitionRule = {
                        when: { key: 'goal', op: 'eq', value: '' },
                        target: COMPLETE_TARGET,
                      };
                      onUpdateScreen((s) => ({ ...s, next: [newRule, ...s.next] }));
                    }}
                  >
                    <IconPlus size={12} /> Add Branch
                  </button>
                </>
              }
            >

              {screen.next.length === 0 ? (
                <div className="empty-card">
                  Advances linearly to the next screen. Add a branch to route users conditionally.
                </div>
              ) : (
                screen.next.map((rule, idx) => (
                  <div key={idx} className="rule-card">
                    <div className="rule-card-header">
                      <span className="rule-badge">
                        {rule.when ? `Condition ${idx + 1}` : 'Default Next'}
                      </span>
                      <button
                        type="button"
                        className="icon-btn danger"
                        aria-label={`Remove rule ${idx + 1}`}
                        onClick={() =>
                          onUpdateScreen((s) => ({
                            ...s,
                            next: s.next.filter((_, i) => i !== idx),
                          }))
                        }
                      >
                        <IconTrash size={13} />
                      </button>
                    </div>

                    {rule.when && (
                      <div className="rule-cond-grid">
                        <input
                          aria-label={`Rule ${idx + 1} key`}
                          autoComplete="off"
                          spellCheck={false}
                          placeholder="goal…"
                          value={rule.when.key}
                          onChange={(e) =>
                            onUpdateScreen((s) => ({
                              ...s,
                              next: s.next.map((r, i) =>
                                i === idx && r.when
                                  ? { ...r, when: { ...r.when, key: e.target.value } }
                                  : r,
                              ),
                            }))
                          }
                        />
                        <select
                          aria-label={`Rule ${idx + 1} operator`}
                          value={rule.when.op}
                          onChange={(e) =>
                            onUpdateScreen((s) => ({
                              ...s,
                              next: s.next.map((r, i) =>
                                i === idx && r.when
                                  ? {
                                      ...r,
                                      when: {
                                        ...r.when,
                                        op: e.target.value as 'eq' | 'neq' | 'contains' | 'exists',
                                      },
                                    }
                                  : r,
                              ),
                            }))
                          }
                        >
                          <option value="eq">equals</option>
                          <option value="neq">not equals</option>
                          <option value="contains">contains</option>
                          <option value="exists">exists</option>
                        </select>
                        {rule.when.op !== 'exists' && (
                          <input
                            aria-label={`Rule ${idx + 1} value`}
                            autoComplete="off"
                            spellCheck={false}
                            placeholder="calm…"
                            value={String(rule.when.value ?? '')}
                            onChange={(e) =>
                              onUpdateScreen((s) => ({
                                ...s,
                                next: s.next.map((r, i) =>
                                  i === idx && r.when
                                    ? { ...r, when: { ...r.when, value: e.target.value } }
                                    : r,
                                ),
                              }))
                            }
                          />
                        )}
                      </div>
                    )}

                    <div className="field">
                      <label htmlFor={`rule-tgt-${idx}`}>Navigate To</label>
                      <select
                        id={`rule-tgt-${idx}`}
                        value={rule.target}
                        onChange={(e) =>
                          onUpdateScreen((s) => ({
                            ...s,
                            next: s.next.map((r, i) =>
                              i === idx ? { ...r, target: e.target.value } : r,
                            ),
                          }))
                        }
                      >
                        {flow.screens
                          .filter((t) => t.id !== screen.id)
                          .map((t) => (
                            <option key={t.id} value={t.id}>
                              {t.name}
                            </option>
                          ))}
                        <option value={COMPLETE_TARGET}>Finish</option>
                      </select>
                    </div>
                  </div>
                ))
              )}
            </FigSection>
          </div>
        )}

        {/* THEME TAB */}
        {tab === 'theme' && (
          <div className="field-stack">
            <FigSection
              id="theme-appearance-mode"
              title="Appearance"
              actions={
                <>
                  <button
                    type="button"
                    className="ghost-sm-btn"
                    title={`Auto-generate a matching ${colorMode === 'light' ? 'Light' : 'Dark'} palette from ${colorMode === 'light' ? 'Dark' : 'Light'} Mode`}
                    onClick={() => onAutoDeriveOppositeTheme(colorMode)}
                  >
                    <IconRotate size={11} /> Auto from {colorMode === 'light' ? 'Dark' : 'Light'}
                  </button>
                </>
              }
            >
              <div className="mode-scope-seg two-col" role="group" aria-label="Edit Theme Color Mode">
                <button
                  type="button"
                  className={`mode-scope-btn ${colorMode === 'light' ? 'active light' : ''}`}
                  aria-pressed={colorMode === 'light'}
                  onClick={() => onChangeColorMode('light')}
                >
                  <IconSun size={12} />
                  <span>Light Mode</span>
                </button>
                <button
                  type="button"
                  className={`mode-scope-btn ${colorMode === 'dark' ? 'active dark' : ''}`}
                  aria-pressed={colorMode === 'dark'}
                  onClick={() => onChangeColorMode('dark')}
                >
                  <IconMoon size={12} />
                  <span>Dark Mode</span>
                </button>
              </div>
            </FigSection>

            <FigSection
              id="presets-mode"
              title={<>Presets ({colorMode === 'light' ? 'Light' : 'Dark'} Mode)</>}
            >
              <div className="preset-grid">
                {THEME_PRESETS.map((preset) => (
                  <button
                    key={preset.name}
                    type="button"
                    className="preset-card"
                    onClick={() => onUpdateTheme(() => preset.theme)}
                  >
                    <span
                      className="preset-bar"
                      style={{ background: buildThemeBackground(preset.theme) }}
                      aria-hidden="true"
                    >
                      <span
                        className="preset-accent-dot"
                        style={{ background: preset.theme.primary }}
                      />
                    </span>
                    <span className="preset-name-row">
                      <span className="preset-name">{preset.name}</span>
                      <span className="preset-mode-tag">
                        {preset.modeHint === 'light' ? '☀' : '☾'}
                      </span>
                    </span>
                  </button>
                ))}
              </div>
            </FigSection>

            <FigSection
              id="canvas-fill-and-gradient"
              title={<>Canvas Fill &amp; Gradient</>}
            >

              <div className="inline-seg" role="group" aria-label="Background Fill Type">
                {(
                  [
                    ['solid', 'Solid'],
                    ['linear', 'Linear'],
                    ['radial', 'Radial'],
                  ] as const
                ).map(([kind, label]) => (
                  <button
                    key={kind}
                    type="button"
                    className={bgFill.kind === kind ? 'active' : ''}
                    onClick={() => {
                      if (kind === 'solid') {
                        setBgFill({ kind: 'solid', color: themeTabTheme.background });
                      } else if (kind === 'linear') {
                        setBgFill({
                          kind: 'linear',
                          angle: bgFill.kind === 'linear' ? bgFill.angle : 165,
                          stops:
                            bgFill.kind === 'solid'
                              ? [
                                  { id: 's1', color: themeTabTheme.background, position: 0, opacity: 100 },
                                  {
                                    id: 's2',
                                    color: colorMode === 'light' ? '#E9EEEC' : '#141715',
                                    position: 100,
                                    opacity: 100,
                                  },
                                ]
                              : bgFill.stops,
                        });
                      } else {
                        setBgFill({
                          kind: 'radial',
                          stops:
                            bgFill.kind === 'solid'
                              ? [
                                  {
                                    id: 's1',
                                    color: colorMode === 'light' ? '#DDF3E6' : '#244031',
                                    position: 0,
                                    opacity: 100,
                                  },
                                  { id: 's2', color: themeTabTheme.background, position: 100, opacity: 100 },
                                ]
                              : bgFill.stops,
                        });
                      }
                    }}
                  >
                    {label}
                  </button>
                ))}
              </div>

              <FillPickerTrigger
                id="bg-fill-picker"
                fill={bgFill}
                onFillChange={setBgFill}
                gradientFallbackHex={colorMode === 'light' ? '#E9EEEC' : '#141715'}
                flowColors={themeFlowColors}
                savedStyles={savedColorStyles}
                onSaveStyle={onSaveColorStyle}
                onDeleteStyle={onDeleteColorStyle}
                ariaLabel="Edit canvas background fill"
              />

              {bgFill.kind === 'solid' ? (
                <div className="color-field">
                  <label htmlFor="bg-solid-color">Background Color</label>
                  <div className="color-control">
                    <ColorPickerTrigger
                      id="bg-solid-color"
                      value={bgFill.color}
                      onChange={(hex) => setBgFill({ kind: 'solid', color: hex })}
                      flowColors={themeFlowColors}
                      savedStyles={savedColorStyles}
                      onSaveStyle={onSaveColorStyle}
                      onDeleteStyle={onDeleteColorStyle}
                      ariaLabel="Canvas background color"
                    />
                  </div>
                </div>
              ) : (
                <>
                  {bgFill.kind === 'linear' && (
                    <div className="field">
                      <label htmlFor="grad-angle">
                        Angle (<span className="tabular">{bgFill.angle}°</span>)
                      </label>
                      <input
                        id="grad-angle"
                        type="range"
                        min={0}
                        max={360}
                        value={bgFill.angle}
                        onChange={(e) => setBgFill({ ...bgFill, angle: Number(e.target.value) })}
                      />
                    </div>
                  )}

                  <div className="sublist">
                    <div className="sublist-header">
                      <span>Stops ({bgFill.stops.length})</span>
                      {bgFill.stops.length < 6 && (
                        <button
                          type="button"
                          className="ghost-sm-btn"
                          onClick={() => {
                            const newStop: GradientStop = {
                              id: `s_${Date.now().toString(36).slice(-3)}`,
                              color: '#2E7D4F',
                              position: 50,
                              opacity: 100,
                            };
                            setBgFill({ ...bgFill, stops: [...bgFill.stops, newStop] });
                          }}
                        >
                          <IconPlus size={12} /> Stop
                        </button>
                      )}
                    </div>

                    {bgFill.stops.map((stop, idx) => (
                      <div key={stop.id} className="grad-stop-row">
                        <input
                          aria-label={`Stop ${idx + 1} position percent`}
                          className="stop-pct-input tabular"
                          type="number"
                          min={0}
                          max={100}
                          value={stop.position}
                          onChange={(e) => {
                            const position = Math.max(0, Math.min(100, Number(e.target.value) || 0));
                            setBgFill({
                              ...bgFill,
                              stops: bgFill.stops.map((s, i) => (i === idx ? { ...s, position } : s)),
                            });
                          }}
                        />
                        <ColorPickerTrigger
                          compact
                          showHex={false}
                          value={stop.color}
                          alpha={stop.opacity}
                          onChange={(hex) =>
                            setBgFill({
                              ...bgFill,
                              stops: bgFill.stops.map((s, i) =>
                                i === idx ? { ...s, color: hex } : s,
                              ),
                            })
                          }
                          onAlphaChange={(opacity) =>
                            setBgFill({
                              ...bgFill,
                              stops: bgFill.stops.map((s, i) =>
                                i === idx ? { ...s, opacity } : s,
                              ),
                            })
                          }
                          flowColors={themeFlowColors}
                          savedStyles={savedColorStyles}
                          onSaveStyle={onSaveColorStyle}
                          onDeleteStyle={onDeleteColorStyle}
                          ariaLabel={`Stop ${idx + 1} color`}
                        />
                        <span className="color-hex" translate="no">
                          {stop.color}
                        </span>
                        <input
                          aria-label={`Stop ${idx + 1} opacity percent`}
                          className="stop-pct-input tabular"
                          type="number"
                          min={0}
                          max={100}
                          value={stop.opacity}
                          onChange={(e) => {
                            const opacity = Math.max(0, Math.min(100, Number(e.target.value) || 0));
                            setBgFill({
                              ...bgFill,
                              stops: bgFill.stops.map((s, i) => (i === idx ? { ...s, opacity } : s)),
                            });
                          }}
                        />
                        {bgFill.stops.length > 2 && (
                          <button
                            type="button"
                            className="icon-btn danger"
                            aria-label={`Remove stop ${idx + 1}`}
                            onClick={() =>
                              setBgFill({
                                ...bgFill,
                                stops: bgFill.stops.filter((_, i) => i !== idx),
                              })
                            }
                          >
                            <IconTrash size={12} />
                          </button>
                        )}
                      </div>
                    ))}
                  </div>
                </>
              )}
            </FigSection>

            <FigSection
              id="selection-colors-and-surface"
              title={<>Selection Colors &amp; Surface</>}
            >
              {(
                [
                  ['primary', 'Primary Brand'],
                  ['primaryText', 'Button Text'],
                  ['accent', 'Accent'],
                  ['surface', 'Card Surface'],
                  ['surfaceActive', 'Selected Surface'],
                  ['border', 'Border Stroke'],
                  ['textPrimary', 'Primary Text'],
                  ['textSecondary', 'Muted Text'],
                ] as const
              ).map(([key, label]) => (
                <div key={key} className="color-field">
                  <label htmlFor={`tok-${key}`}>{label}</label>
                  <div className="color-control">
                    <ColorPickerTrigger
                      id={`tok-${key}`}
                      value={themeTabTheme[key]}
                      onChange={(hex) => onUpdateTheme((t) => ({ ...t, [key]: hex }))}
                      flowColors={themeFlowColors}
                      savedStyles={savedColorStyles}
                      onSaveStyle={onSaveColorStyle}
                      onDeleteStyle={onDeleteColorStyle}
                      ariaLabel={`${label} color`}
                    />
                  </div>
                </div>
              ))}

              <div className="field">
                <span className="color-field-label">Font of headings and buttons</span>
                <FontPicker label="Font of headings and buttons" value={headingFont(themeTabTheme)} inFlow={textFonts.inFlow} onPick={(family = 'system') => onUpdateTheme((t) => withHeadingFont(t, family, kindOf(family)))} />
              </div>
              <div className="field">
                <span className="color-field-label">Font of other text</span>
                <FontPicker label="Font of other text" value={bodyFont(themeTabTheme)} inFlow={textFonts.inFlow} onPick={(family = 'system') => onUpdateTheme((t) => ({ ...t, bodyFont: family === 'system' ? undefined : family }))} />
              </div>

              <div className="field">
                <label htmlFor="tok-back">Back button</label>
                <select
                  id="tok-back"
                  value={themeTabTheme.backStyle ?? 'text'}
                  onChange={(e) => onUpdateTheme((t) => ({ ...t, backStyle: e.target.value === 'text' ? undefined : (e.target.value as BackStyle) }))}
                >
                  <option value="text">The word “Back”</option>
                  <option value="chevron">Chevron</option>
                  <option value="round">Chevron on a round button</option>
                </select>
              </div>

              <div className="field">
                <label htmlFor="tok-rad">
                  Global Radius (<span className="tabular">{themeTabTheme.radius} px</span>)
                </label>
                <input
                  id="tok-rad"
                  type="range"
                  min={0}
                  max={28}
                  value={themeTabTheme.radius}
                  onChange={(e) => onUpdateTheme((t) => ({ ...t, radius: Number(e.target.value) }))}
                />
              </div>

              <div className="field">
                <label htmlFor="tok-fx">Card Surface Effect</label>
                <select
                  id="tok-fx"
                  value={themeTabTheme.cardEffect}
                  onChange={(e) =>
                    onUpdateTheme((t) => ({ ...t, cardEffect: e.target.value as EffectKind }))
                  }
                >
                  <option value="none">None</option>
                  <option value="drop_shadow">Drop Shadow</option>
                  <option value="inner_shadow">Inner Shadow</option>
                  <option value="glass">Glass</option>
                  <option value="background_blur">Background Blur</option>
                </select>
              </div>
            </FigSection>
          </div>
        )}

        {/* CODE TAB */}
        {tab === 'code' && (
          <div className="field-stack">
            <FigSection
              id="react-native-expo-sdk"
              title={<>React Native / Expo SDK</>}
              actions={
                <>
                  <button
                    type="button"
                    className="ghost-sm-btn"
                    onClick={() => void copyText(sdkSnippet, 'sdk')}
                  >
                    {copiedKey === 'sdk' ? (
                      <>
                        <IconCheck size={12} /> Copied
                      </>
                    ) : (
                      <>
                        <IconCopy size={12} /> Copy
                      </>
                    )}
                  </button>
                </>
              }
            >
              <pre className="code-view" translate="no" tabIndex={0} aria-label="SDK code">
                {sdkSnippet}
              </pre>
              <p className="helper-copy">An app in Swift, Kotlin or Flutter? Its code is under Connect app.</p>
            </FigSection>

            <FigSection
              id="sdui-flow-json"
              title={<>SDUI Flow JSON</>}
              actions={
                <>
                  <button
                    type="button"
                    className="ghost-sm-btn"
                    onClick={() => void copyText(JSON.stringify(flow, null, 2), 'json')}
                  >
                    {copiedKey === 'json' ? (
                      <>
                        <IconCheck size={12} /> Copied
                      </>
                    ) : (
                      <>
                        <IconCopy size={12} /> Copy
                      </>
                    )}
                  </button>
                </>
              }
            >
              <pre className="code-view" translate="no" tabIndex={0} aria-label="Flow JSON">
                {JSON.stringify(flow, null, 2)}
              </pre>
            </FigSection>
          </div>
        )}
      </div>
    </aside>
    </LookColors>
  );
}
