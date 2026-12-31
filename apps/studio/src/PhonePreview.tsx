import React, { createContext, memo, useContext, useEffect, useLayoutEffect, useRef, useState } from 'react';
import {
  advanceSession,
  backgroundFillCss,
  bodyFont,
  createFlowSession,
  elementLayer,
  getFlowProgress,
  getScreenById,
  goBackSession,
  headingFont,
  inCase,
  mediaShadeCss,
  inferThemeMode,
  interpolateCopy,
  optionLabelsOf,
  withResults,
  readableOn,
  isCutout,
  stickerKind,
  STICKERS,
  interactionEnd,
  interactionForCta,
  interactionForAnswer,
  interactionForHold,
  interactionForShake,
  interactionForSwipe,
  interactionForTap,
  swipeDirection,
  letsTapsThrough,
  isScreenValid,
  openScreenSession,
  resolveFlowTheme,
  resolveScreenForMode,
  type AnswerMap,
  type Block,
  type BlockSlot,
  type ColorMode,
  type EffectKind,
  type ElementAction,
  type ElementAnimation,
  type ElementAnimationEasing,
  type Flow,
  type Interaction,
  type FontFile,
  type QuizOption,
  type FlowSessionState,
  type Shape,
  type ShapeKind,
  type Theme,
} from '@kopees/core';
import type { PreviewRunStore } from './previewRun';
import type { DevicePreset } from './devices';
import {
  buildElementTransform,
  computeDragPosition,
  DRAG_ACTIVATION_PX,
  type DragPositionBus,
  type RectBox,
  type SafeAreaBounds,
} from './shell/dragSnap';
import { clearGuides, drawGuides, drawnBounds, placeGuideLayer, type GuideLayer } from './shell/dragGuides';
import { IconShape } from './IconShape';
import { VectorIcon } from './VectorIcons';
import { cssFamily, lettersOf, useFlowFonts } from './flowFonts';
import { DecorLayer, FeatureCards, NumberPickerPreview, PercentLoader, PhoneFrame, ReviewCards, Sticker, seeThrough, tiltStyle } from './StickerArt';
import { MotionPicture } from './MotionPicture';
import { useHold, usePreviewInteractions, type PlayRequest } from './previewInteractions';
import { MediaRenderer } from './VisualAssets';
import { ShapeArt } from './ShapeArt';
import { DrawSurface, SelectionBox, withChange, type ElementChange } from './SelectionBox';
import { shapeLabel } from './shell/shapeTools';

/** The font files of the flow on screen, for each of its elements. */
const FontFiles = createContext<readonly FontFile[]>([]);

export type SelectionTarget =
  | { kind: 'frame' }
  | { kind: 'header' }
  | { kind: 'cta' }
  | { kind: 'block'; blockId: string };

const BLOCK_ACCESSIBLE_LABELS: Record<Block['type'], string> = {
  heading: 'Heading',
  subtext: 'Subtext',
  badge: 'Badge',
  media: 'Media',
  icon: 'Icon',
  switch: 'Switch',
  button: 'Button',
  spacer: 'Spacer',
  hero: 'Hero',
  quiz_single: 'Single Choice Quiz',
  quiz_multi: 'Multi Choice Quiz',
  text_input: 'Text Input',
  social_proof: 'Social Proof',
  loader: 'Loader',
  permission: 'Permission',
  feature_list: 'Feature List',
  media_showcase: 'Media Showcase',
  comparison: 'Comparison',
  paywall_handoff: 'Trial Timeline',
  custom: 'Custom Block',
};

export function getDragAccessibleLabel(block: Block): string {
  if (block.type === 'spacer' && block.shape) return shapeLabel(block.shape.kind);
  return BLOCK_ACCESSIBLE_LABELS[block.type] ?? block.type;
}

export function buildThemeBackground(theme: Theme, fill = theme.backgroundFill): string {
  if (!fill) {
    return theme.background;
  }
  // See-through stops show the theme's background, like on a phone.
  return fill.kind === 'solid' ? fill.color : `${backgroundFillCss(fill)} ${theme.background}`;
}

export function buildEffectStyle(effect?: EffectKind): React.CSSProperties {
  switch (effect) {
    case 'drop_shadow':
      return { boxShadow: '0 10px 24px rgba(0, 0, 0, 0.28)' };
    case 'inner_shadow':
      return { boxShadow: 'inset 0 2px 8px rgba(0, 0, 0, 0.34)' };
    case 'glass':
      return {
        backdropFilter: 'blur(14px)',
        boxShadow: 'inset 0 1px 0 rgba(255,255,255,0.18), 0 8px 24px rgba(0,0,0,0.2)',
      };
    case 'background_blur':
      return { backdropFilter: 'blur(18px)' };
    default:
      return {};
  }
}

export function getAnimationEasingCss(easing?: ElementAnimationEasing): string {
  switch (easing) {
    case 'spring':
      return 'cubic-bezier(0.34, 1.56, 0.64, 1)';
    case 'ease_in_out':
      return 'cubic-bezier(0.45, 0, 0.55, 1)';
    case 'linear':
      return 'linear';
    case 'ease_out':
    default:
      return 'cubic-bezier(0.16, 1, 0.3, 1)';
  }
}

function ElementMotionShell({
  animation,
  replayKey,
  children,
}: {
  animation?: ElementAnimation;
  replayKey: string;
  children: React.ReactNode;
}) {
  const entrance = animation?.entrance ?? 'none';
  const loop = animation?.loop ?? 'none';
  const tapEffect = animation?.tapEffect ?? 'none';

  if (entrance === 'none' && loop === 'none' && tapEffect === 'none') {
    return <>{children}</>;
  }

  const entranceStyle: React.CSSProperties | undefined =
    entrance !== 'none'
      ? {
          animationDuration: `${animation?.durationMs ?? 380}ms`,
          animationDelay: `${animation?.delayMs ?? 0}ms`,
          animationTimingFunction: getAnimationEasingCss(animation?.easing),
        }
      : undefined;

  const loopStyle: React.CSSProperties | undefined =
    loop !== 'none' && entrance !== 'none'
      ? {
          animationDelay: `${(animation?.delayMs ?? 0) + (animation?.durationMs ?? 380)}ms`,
        }
      : undefined;

  return (
    <div
      key={replayKey}
      className={`el-anim-shell ${entrance !== 'none' ? `el-enter-${entrance}` : ''}`}
      style={entranceStyle}
    >
      <div
        className={`el-loop-shell ${loop !== 'none' ? `el-loop-${loop}` : ''} ${
          tapEffect !== 'none' ? `el-tap-${tapEffect}` : ''
        }`}
        style={loopStyle}
      >
        {children}
      </div>
    </div>
  );
}

interface PhonePreviewProps {
  flow: Flow;
  device: DevicePreset;
  scale: number;
  selectedScreenId: string;
  interactive: boolean;
  resetSignal: number;
  animationReplayKey?: number;
  colorMode?: ColorMode;
  onColorModeChange?: (mode: ColorMode) => void;
  editModeScope?: 'both' | ColorMode;
  selection?: SelectionTarget;
  onSelectTarget?: (target: SelectionTarget) => void;
  onDragStart?: () => void;
  onDragOffset?: (target: SelectionTarget, offsetX: number, offsetY: number) => void;
  onDragCommit?: (target: SelectionTarget, offsetX: number, offsetY: number) => void;
  onNudgeTarget?: (target: SelectionTarget, dx: number, dy: number) => void;
  dragPositionBus?: DragPositionBus;
  /** Gets the preview's answers as they change, and null when it stops. */
  previewRun?: PreviewRunStore;
  /** Show a grid while an element moves, and snap to it. */
  showGrid?: boolean;
  /** The shape tool that's on: the next drag on the phone draws one. */
  shapeTool?: ShapeKind | null;
  onDrawShape?: (shape: Shape, at: { offsetX: number; offsetY: number }) => void;
  /** One of the selected element's handles was dragged. */
  onChangeElement?: (blockId: string, change: ElementChange) => void;
  /** A right click on an element. */
  onElementMenu?: (blockId: string, at: { x: number; y: number }) => void;
  onSelectScreen?: (screenId: string) => void;
  /** Plays one of the screen's interactions while editing. */
  playRequest?: PlayRequest;
}

/** The pointer, and the keys that change how a drag works. */
interface DragPointer {
  x: number;
  y: number;
  straight: boolean;
  free: boolean;
}

const pointerOf = (e: React.PointerEvent): DragPointer => ({ x: e.clientX, y: e.clientY, straight: e.shiftKey, free: e.metaKey || e.ctrlKey });

interface ActiveDragState {
  target: SelectionTarget;
  zoneEl: HTMLElement;
  pointerId: number;
  startClientX: number;
  startClientY: number;
  origX: number;
  origY: number;
  lastX: number;
  lastY: number;
  baseRect: RectBox;
  safeArea: SafeAreaBounds;
  /** The phone's real screen: its border takes a few pixels of the device's size. */
  screen: { width: number; height: number };
  siblings: RectBox[];
  /** Shapes may stick out of the screen. */
  bleed: boolean;
  marginX: number;
  guides: GuideLayer | null;
  centerXPin: boolean;
  centerYPin: boolean;
  activated: boolean;
}

/** Starts the interaction of a tapped element. Undefined while editing, or when it has none. */
const TapContext = createContext<(id: string) => (() => void) | undefined>(() => undefined);
/** Starts what a long press on an element does. */
const HoldContext = createContext<(id: string) => (() => void) | undefined>(() => undefined);
/** Whether a tap on an element is meant for what lies behind it. */
const TapsThroughContext = createContext<(block: Block) => boolean>(() => false);

function getBlockHeaderZone(block: Block): 'left' | 'center' | 'right' {
  if ('align' in block && block.align) return block.align;
  if (block.layout?.horizontalAlign) return block.layout.horizontalAlign;
  return 'right';
}

export const PhonePreview = memo(function PhonePreview({
  flow,
  device,
  scale,
  selectedScreenId,
  interactive,
  resetSignal,
  animationReplayKey = 0,
  colorMode,
  onColorModeChange,
  editModeScope = 'both',
  selection = { kind: 'frame' },
  onSelectTarget,
  onDragStart,
  onDragOffset,
  onDragCommit,
  onNudgeTarget,
  dragPositionBus,
  previewRun,
  showGrid = false,
  shapeTool = null,
  onDrawShape,
  onChangeElement,
  onElementMenu,
  onSelectScreen,
  playRequest,
}: PhonePreviewProps) {
  const [session, setSession] = useState<FlowSessionState>(() => createFlowSession(flow));
  const [resizing, setResizing] = useState<{ blockId: string; change: ElementChange } | null>(null);
  const [uncontrolledColorMode, setUncontrolledColorMode] = useState<ColorMode | null>(null);
  const phoneScreenRef = useRef<HTMLDivElement>(null);
  const statusBarRef = useRef<HTMLDivElement>(null);
  const bodyRef = useRef<HTMLDivElement>(null);
  const contentRef = useRef<HTMLDivElement>(null);
  const footerRef = useRef<HTMLDivElement>(null);
  const bottomBarRef = useRef<HTMLDivElement>(null);
  const guidesRef = useRef<HTMLDivElement>(null);
  const coordReadoutRef = useRef<HTMLDivElement>(null);
  const dragRef = useRef<ActiveDragState | null>(null);
  const rafIdRef = useRef<number | null>(null);
  const pendingClientRef = useRef<DragPointer | null>(null);
  const suppressClickRef = useRef(false);
  const settleTimersRef = useRef<Set<number>>(new Set());

  useEffect(() => {
    if (interactive) {
      setSession(createFlowSession(flow));
    }
  }, [interactive, flow.id, resetSignal]);

  const { answers: runAnswers, completed: runCompleted } = session;
  useEffect(() => {
    previewRun?.set(interactive ? { answers: runAnswers, completed: runCompleted } : null);
  }, [previewRun, interactive, runAnswers, runCompleted]);
  useEffect(() => () => previewRun?.set(null), [previewRun]);

  useEffect(() => {
    return () => {
      if (rafIdRef.current !== null && typeof window !== 'undefined') {
        window.cancelAnimationFrame(rafIdRef.current);
      }
      for (const id of settleTimersRef.current) {
        if (typeof window !== 'undefined') window.clearTimeout(id);
      }
      settleTimersRef.current.clear();
      dragPositionBus?.emit(null);
    };
  }, [dragPositionBus]);

  const fontFiles = useFlowFonts(flow);

  const activeScreenId = interactive ? session.currentScreenId : selectedScreenId;
  const rawScreen = getScreenById(flow, activeScreenId) ?? flow.screens[0];
  const activeColorMode: ColorMode =
    colorMode ?? uncontrolledColorMode ?? inferThemeMode(flow.theme);
  const theme = resolveFlowTheme(flow, activeColorMode);
  const screen = rawScreen ? resolveScreenForMode(rawScreen, activeColorMode) : undefined;

  const endInteraction = useRef<(interaction: Interaction) => void>(() => {});
  const playInteraction = usePreviewInteractions({
    root: phoneScreenRef,
    screen,
    size: { width: device.width, height: device.height },
    live: interactive && !session.completed,
    request: playRequest,
    onEnd: (interaction) => endInteraction.current(interaction),
  });
  const [layersFailed, setLayersFailed] = useState<string | null>(null);
  const swipe = useRef<{ from: { x: number; y: number } | null; done: boolean }>({ from: null, done: false });

  if (!screen) return null;

  const setColorMode = (nextMode: ColorMode) => {
    if (onColorModeChange) {
      onColorModeChange(nextMode);
    } else {
      setUncontrolledColorMode(nextMode);
    }
  };

  const ink = screen.inkColor;
  const quietInk = ink ? seeThrough(ink, 84) : theme.textSecondary;
  const decor = screen.decor;
  const layer = { width: device.width, height: device.height, theme, live: interactive };
  const screenBg = buildThemeBackground(theme, screen.backgroundFill ?? theme.backgroundFill);

  const modePillPrefix =
    editModeScope === 'light' ? '☀ ' : editModeScope === 'dark' ? '☾ ' : '';

  const progress = interactive
    ? getFlowProgress(flow, session)
    : (flow.screens.findIndex((s) => s.id === screen.id) + 1) / Math.max(1, flow.screens.length);

  const canContinue = !interactive || isScreenValid(screen, session.answers);

  const setAnswer = (key: string, value: string | string[] | number | boolean) => {
    if (!interactive) return;
    setSession((prev) => ({
      ...prev,
      answers: { ...prev.answers, [key]: value },
    }));
    const reaction = interactionForAnswer(screen, session.answers, { ...session.answers, [key]: value });
    if (reaction) playInteraction(reaction);
  };

  const handleNext = (overrideAnswers?: AnswerMap) => {
    if (!interactive) {
      const idx = flow.screens.findIndex((s) => s.id === screen.id);
      const next = flow.screens[idx + 1];
      if (next) onSelectScreen?.(next.id);
      return;
    }
    const nextState = advanceSession(
      flow,
      overrideAnswers ? { ...session, answers: overrideAnswers } : session,
    );
    setSession(nextState);
  };

  const handleBack = () => {
    if (!interactive) return;
    setSession((prev) => goBackSession(prev));
  };

  const handleCompleteNow = () => {
    if (!interactive) return;
    setSession((prev) => ({ ...prev, completed: true }));
  };

  endInteraction.current = (interaction) => {
    switch (interactionEnd(interaction)) {
      case 'next':
        if (canContinue) handleNext();
        return;
      case 'skip':
        handleNext();
        return;
      case 'back':
        handleBack();
        return;
      case 'complete':
        handleCompleteNow();
        return;
      case 'screen':
        setSession((prev) => openScreenSession(flow, prev, interaction.screenId ?? ''));
    }
  };
  const starter = (interaction: Interaction | undefined) =>
    interactive && interaction
      ? () => {
          if (interactionEnd(interaction) !== 'next' || canContinue) playInteraction(interaction);
        }
      : undefined;
  const tapOn = (id: string) => starter(interactionForTap(screen, id));
  const holdOn = (id: string) => starter(interactionForHold(screen, id));
  const shake = !session.completed ? starter(interactionForShake(screen)) : undefined;
  const swipeHandlers = interactive && !session.completed && screen.interactions?.some((i) => i.on === 'swipe')
    ? {
        onPointerDown: (e: React.PointerEvent) => {
          swipe.current.done = false;
          // What people drag or scroll sideways keeps its own movement.
          const own = (e.target as Element).closest('input, textarea, [role="slider"], .cards-track, .is-playful');
          swipe.current.from = own ? null : { x: e.clientX, y: e.clientY };
        },
        onPointerUp: (e: React.PointerEvent) => {
          const { from } = swipe.current;
          swipe.current.from = null;
          const direction = from && swipeDirection((e.clientX - from.x) / scale, (e.clientY - from.y) / scale);
          if (!direction) return;
          swipe.current.done = true;
          starter(interactionForSwipe(screen, direction))?.();
        },
        // The click that ends a swipe isn't a tap.
        onClickCapture: (e: React.MouseEvent) => {
          if (swipe.current.done && e.detail > 0) e.stopPropagation();
        },
      }
    : null;
  const ctaInteraction = interactive ? interactionForCta(screen) : undefined;
  const layers = screen.backgroundMedia?.layers ?? [];
  const layersKey = layers.map((l) => l.url).join(' ');

  const handleElementAction = (action: ElementAction, opts?: { url?: string }) => {
    switch (action) {
      case 'none':
        return;
      case 'back':
        handleBack();
        return;
      case 'next':
      case 'skip':
      case 'permission':
        handleNext();
        return;
      case 'complete':
        handleCompleteNow();
        return;
      case 'toggle_theme':
        setColorMode(activeColorMode === 'dark' ? 'light' : 'dark');
        return;
      case 'set_light_mode':
        setColorMode('light');
        return;
      case 'set_dark_mode':
        setColorMode('dark');
        return;
      case 'open_url':
        if (opts?.url && /^https?:\/\//i.test(opts.url) && typeof window !== 'undefined') {
          window.open(opts.url, '_blank', 'noopener,noreferrer');
        }
        return;
    }
  };

  // While a handle is dragged, the element shows its new size without a new version of the flow.
  const blocks = resizing
    ? screen.blocks.map((b) => (b.id === resizing.blockId ? withChange(b, resizing.change) : b))
    : screen.blocks;
  const headerBlocks = blocks.filter((b) => b.slot === 'header');
  const bodyBlocks = blocks.filter((b) => !b.slot || b.slot === 'body');
  const footerBlocks = blocks.filter((b) => b.slot === 'footer');

  const headerLeftBlocks = headerBlocks.filter((b) => getBlockHeaderZone(b) === 'left');
  const headerCenterBlocks = headerBlocks.filter((b) => getBlockHeaderZone(b) === 'center');
  const headerRightBlocks = headerBlocks.filter((b) => getBlockHeaderZone(b) === 'right');

  const showBuiltInBack = screen.showBack && (!interactive || session.history.length > 1);
  const showFooterRegion = !screen.hideCta || footerBlocks.length > 0;

  const labels = optionLabelsOf(flow);
  const answers = withResults(flow, session.answers, screen);
  const t = (str: string) =>
    interpolateCopy(str, interactive ? answers : {}, session.attributes, labels);

  const bezelPad = 12;
  const outerWidth = device.width + bezelPad * 2;
  const outerHeight = device.height + bezelPad * 2;

  const canDirectSelect = !interactive && Boolean(onSelectTarget);
  const canDragElements = canDirectSelect && Boolean(onDragCommit || onDragOffset);
  const selectZone = (e: React.MouseEvent, target: SelectionTarget) => {
    if (!canDirectSelect) return;
    e.stopPropagation();
    if (suppressClickRef.current) return;
    onSelectTarget?.(target);
  };

  const selectedBlock = canDirectSelect && selection.kind === 'block' ? blocks.find((b) => b.id === selection.blockId) : undefined;

  /** The element in front at a point of the window. */
  const elementAt = (x: number, y: number): string | undefined =>
    document
      .elementsFromPoint(x, y)
      .filter((el) => phoneScreenRef.current?.contains(el))
      .map((el) => el.closest<HTMLElement>('[data-drag-id]')?.dataset.dragId)
      .find(Boolean);

  const openMenu = (e: React.MouseEvent) => {
    if (!canDirectSelect || !onElementMenu) return;
    const onBox = (e.target as Element).closest('.select-box');
    const id = onBox && selectedBlock ? selectedBlock.id : elementAt(e.clientX, e.clientY);
    if (!id || id === 'cta') return;
    e.preventDefault();
    if (id !== selectedBlock?.id) onSelectTarget?.({ kind: 'block', blockId: id });
    onElementMenu(id, { x: e.clientX, y: e.clientY });
  };

  const hideDragOverlays = () => {
    clearGuides(guidesRef.current);
    if (coordReadoutRef.current) coordReadoutRef.current.style.opacity = '0';
  };

  const positionOf = (drag: ActiveDragState, pointer: DragPointer) =>
    computeDragPosition({
      origOffsetX: drag.origX,
      origOffsetY: drag.origY,
      rawDeltaX: (pointer.x - drag.startClientX) / scale,
      rawDeltaY: (pointer.y - drag.startClientY) / scale,
      baseRect: drag.baseRect,
      safeArea: drag.safeArea,
      screen: drag.screen,
      marginX: drag.marginX,
      siblings: drag.siblings,
      bleed: drag.bleed,
      scale,
      grid: showGrid,
      snap: !pointer.free,
      straight: pointer.straight,
    });

  const applyDragFrame = (drag: ActiveDragState, pointer: DragPointer) => {
    const res = positionOf(drag, pointer);

    drag.lastX = res.offsetX;
    drag.lastY = res.offsetY;

    drag.zoneEl.style.transform =
      buildElementTransform({
        centerXPin: drag.centerXPin,
        centerYPin: drag.centerYPin,
        offsetX: res.offsetX,
        offsetY: res.offsetY,
      }) ?? '';

    if (drag.guides) drawGuides(drag.guides, res, drag.siblings);

    const readout = coordReadoutRef.current;
    if (readout) {
      readout.textContent = `${res.offsetX}  ${res.offsetY}`;
      // Left of the marker when a gap is measured right below the element.
      const below = res.gaps.find((g) => g.axis === 'y' && Math.abs(g.from - res.visualBottomY) < 1);
      const rx = below
        ? Math.max(64, below.at - 12)
        : Math.max(38, Math.min(device.width - 38, Math.round(res.visualCenterX)));
      const under = below ? (below.from + below.to - readout.offsetHeight) / 2 : res.visualBottomY + 8;
      const ry = Math.max(48, Math.min(device.height - 32, Math.round(under)));
      readout.style.transform = `translate3d(${rx}px, ${ry}px, 0) translateX(${below ? '-100%' : '-50%'})`;
      readout.style.opacity = '1';
    }

    dragPositionBus?.emit({
      screenId: screen.id,
      target: drag.target,
      offsetX: res.offsetX,
      offsetY: res.offsetY,
    });

    return res;
  };

  const startDrag = (
    e: React.PointerEvent,
    target: SelectionTarget,
    origX: number,
    origY: number,
    slot: BlockSlot | 'cta',
  ) => {
    if (!canDragElements || e.button !== 0) return;
    e.stopPropagation();

    const triggerEl = e.currentTarget as HTMLElement;
    const screenEl = phoneScreenRef.current;
    // The selection's box lies over the phone, not in the element.
    const zoneEl =
      triggerEl.closest<HTMLElement>('[data-drag-id]') ??
      (target.kind === 'block' ? screenEl?.querySelector<HTMLElement>(`[data-drag-id="${CSS.escape(target.blockId)}"]`) : null);
    if (!zoneEl || !screenEl) return;

    // Clear any in-flight settle transition before measuring true resting bounds
    zoneEl.classList.remove('is-settling');

    const screenRect = screenEl.getBoundingClientRect();
    const screenSize = { width: screenRect.width / scale, height: screenRect.height / scale };
    const boxOf = (el: HTMLElement): RectBox => {
      const r = drawnBounds(el);
      return {
        left: (r.left - screenRect.left) / scale,
        top: (r.top - screenRect.top) / scale,
        width: (r.right - r.left) / scale,
        height: (r.bottom - r.top) / scale,
      };
    };
    const now = boxOf(zoneEl);
    const baseRect: RectBox = { ...now, left: now.left - origX, top: now.top - origY };

    const statusBottom = statusBarRef.current
      ? (statusBarRef.current.getBoundingClientRect().bottom - screenRect.top) / scale
      : 44;
    const bottomBarTop = bottomBarRef.current
      ? (bottomBarRef.current.getBoundingClientRect().top - screenRect.top) / scale
      : device.height - 24;
    const footerTop = footerRef.current
      ? (footerRef.current.getBoundingClientRect().top - screenRect.top) / scale
      : bottomBarTop;
    const bodyTop = bodyRef.current
      ? (bodyRef.current.getBoundingClientRect().top - screenRect.top) / scale
      : statusBottom + 4;
    const bodyBottom = bodyRef.current
      ? (bodyRef.current.getBoundingClientRect().bottom - screenRect.top) / scale
      : footerTop - 4;

    const safeArea: SafeAreaBounds = {
      left: 8,
      right: screenSize.width - 8,
      top: slot === 'body' ? Math.max(statusBottom + 4, bodyTop + 2) : slot === 'header' ? statusBottom : statusBottom + 4,
      bottom:
        slot === 'footer' || slot === 'cta'
          ? bottomBarTop - 2
          : slot === 'body'
            ? Math.max(bodyTop + 40, Math.min(footerTop - 4, bodyBottom - 2))
            : Math.max(statusBottom + 48, footerTop - 4),
    };

    const siblings = [...screenEl.querySelectorAll<HTMLElement>('[data-drag-id]')]
      .filter((sib) => sib !== zoneEl)
      .map(boxOf)
      .filter((box) => box.height > 0);

    dragRef.current = {
      target,
      zoneEl,
      pointerId: e.pointerId,
      startClientX: e.clientX,
      startClientY: e.clientY,
      origX,
      origY,
      lastX: origX,
      lastY: origY,
      baseRect,
      safeArea,
      screen: screenSize,
      siblings,
      bleed: Boolean(zoneEl.dataset.bleed),
      marginX: contentRef.current ? parseFloat(getComputedStyle(contentRef.current).paddingLeft) || 0 : 0,
      guides: guidesRef.current && placeGuideLayer(guidesRef.current, screenRect, scale, device.screenRadius),
      centerXPin: zoneEl.dataset.centerXPin === '1',
      centerYPin: zoneEl.dataset.centerYPin === '1',
      activated: false,
    };

    try {
      triggerEl.setPointerCapture(e.pointerId);
    } catch {
      // Synthetic pointer events in tests may not support capture
    }
  };

  const moveDrag = (e: React.PointerEvent) => {
    const drag = dragRef.current;
    if (!drag) return;
    pendingClientRef.current = pointerOf(e);

    if (!drag.activated) {
      const dist = Math.hypot(e.clientX - drag.startClientX, e.clientY - drag.startClientY);
      if (dist < DRAG_ACTIVATION_PX) return;
      drag.activated = true;
      suppressClickRef.current = true;
      onSelectTarget?.(drag.target);
      drag.zoneEl.classList.remove('is-settling');
      // Not a class: React rewrites those when the element gets selected mid-drag.
      drag.zoneEl.dataset.dragging = '1';
      phoneScreenRef.current?.classList.add('is-phone-dragging');
    }

    if (rafIdRef.current === null && typeof window !== 'undefined') {
      rafIdRef.current = window.requestAnimationFrame(() => {
        rafIdRef.current = null;
        const active = dragRef.current;
        const pt = pendingClientRef.current;
        if (!active || !pt || !active.activated) return;
        applyDragFrame(active, pt);
      });
    }
  };

  const finishDrag = (e: React.PointerEvent, cancelled: boolean) => {
    const drag = dragRef.current;
    if (!drag) return;
    dragRef.current = null;
    pendingClientRef.current = null;

    if (rafIdRef.current !== null && typeof window !== 'undefined') {
      window.cancelAnimationFrame(rafIdRef.current);
      rafIdRef.current = null;
    }

    const triggerEl = e.currentTarget as HTMLElement;
    try {
      if (triggerEl.hasPointerCapture?.(drag.pointerId)) {
        triggerEl.releasePointerCapture(drag.pointerId);
      }
    } catch {
      // Ignore if capture was already released
    }

    hideDragOverlays();
    phoneScreenRef.current?.classList.remove('is-phone-dragging');
    dragPositionBus?.emit(null);
    delete drag.zoneEl.dataset.dragging;

    if (drag.activated) {
      const finalRes = cancelled ? null : positionOf(drag, pointerOf(e));
      const finalX = finalRes ? finalRes.offsetX : drag.origX;
      const finalY = finalRes ? finalRes.offsetY : drag.origY;

      drag.zoneEl.classList.add('is-settling');
      drag.zoneEl.style.transform =
        buildElementTransform({
          centerXPin: drag.centerXPin,
          centerYPin: drag.centerYPin,
          offsetX: finalX,
          offsetY: finalY,
        }) ?? '';

      const zoneEl = drag.zoneEl;
      if (typeof window !== 'undefined') {
        const timerId = window.setTimeout(() => {
          zoneEl.classList.remove('is-settling');
          settleTimersRef.current.delete(timerId);
        }, 175);
        settleTimersRef.current.add(timerId);
        window.setTimeout(() => {
          suppressClickRef.current = false;
        }, 0);
      } else {
        suppressClickRef.current = false;
      }

      if (!cancelled && (finalX !== drag.origX || finalY !== drag.origY)) {
        if (onDragCommit) {
          onDragCommit(drag.target, finalX, finalY);
        } else {
          onDragStart?.();
          onDragOffset?.(drag.target, finalX, finalY);
        }
      }
    }
  };

  const endDrag = (e: React.PointerEvent) => finishDrag(e, false);
  const cancelDrag = (e: React.PointerEvent) => finishDrag(e, true);

  const handleElementKeyDown = (e: React.KeyboardEvent, target: SelectionTarget) => {
    if (!canDirectSelect || !onNudgeTarget) return;
    if (!['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight'].includes(e.key)) return;
    e.preventDefault();
    e.stopPropagation();
    const step = e.shiftKey ? 10 : 1;
    const dx = e.key === 'ArrowRight' ? step : e.key === 'ArrowLeft' ? -step : 0;
    const dy = e.key === 'ArrowDown' ? step : e.key === 'ArrowUp' ? -step : 0;
    onNudgeTarget(target, dx, dy);
  };

  const animClass = `anim-${screen.animation?.transition ?? 'slide_left'}`;
  const animDuration = `${screen.animation?.durationMs ?? 260}ms`;
  const animEasing = getAnimationEasingCss(screen.animation?.easing);
  const screenReplayBase = `${screen.id}-${animationReplayKey}`;

  const justifyContent =
    screen.contentAlign === 'top'
      ? 'flex-start'
      : screen.contentAlign === 'bottom'
        ? 'flex-end'
        : 'center';

  const ctaStyle = screen.ctaStyle;
  const ctaJustify =
    ctaStyle?.horizontalAlign === 'left'
      ? 'flex-start'
      : ctaStyle?.horizontalAlign === 'right'
        ? 'flex-end'
        : 'center';

  return (
    <FontFiles value={fontFiles}>
    <div
      className="phone-stage-box"
      onContextMenu={openMenu}
      style={{
        width: Math.round(outerWidth * scale),
        height: Math.round(outerHeight * scale),
      }}
    >
      <div
        className={`phone-shell platform-${device.platform}`}
        style={{
          width: outerWidth,
          height: outerHeight,
          borderRadius: device.screenRadius + bezelPad,
          transform: `scale(${scale})`,
          transformOrigin: 'top left',
        }}
        role="region"
        aria-label={`${device.label} (${device.platform === 'ios' ? 'iOS' : 'Android'}) preview`}
      >
        <div
          ref={phoneScreenRef}
          className="phone-screen"
          style={{
            borderRadius: device.screenRadius,
            background: screenBg,
            color: ink ?? theme.textPrimary,
            fontFamily: cssFamily(bodyFont(theme)),
            // Each file is one weight, and phones don't thicken letters.
            ...(fontFiles.length > 0 ? { fontSynthesisWeight: 'none' } : null),
            ['--phone-heading-font' as string]: cssFamily(headingFont(theme)),
          }}
          {...swipeHandlers}
          onClick={(e) => selectZone(e, { kind: 'frame' })}
        >
          <TapContext.Provider value={tapOn}>
          <HoldContext.Provider value={holdOn}>
          <TapsThroughContext.Provider value={(block) => interactive && letsTapsThrough(screen, block)}>
          {/* Optional Full-Screen Background Media Layer (Image, Device Asset, Illustration, Lottie) */}
          {screen.backgroundMedia && (
            <div className="phone-bg-layer" aria-hidden="true">
              <div
                className="phone-bg-media-wrap"
                style={{
                  filter:
                    screen.backgroundMedia.blurPx > 0
                      ? `blur(${screen.backgroundMedia.blurPx}px)`
                      : undefined,
                }}
              >
                {layers.length > 0 && layersFailed !== layersKey ? (
                  layers.map((part) => (
                    <div key={part.id} data-moves={`layer:${part.id}`} className="phone-bg-part">
                      <img src={part.url} alt="" width={device.width} height={device.height} className="phone-bg-img" style={tiltStyle(part.tilt, device.width, true)} onError={() => setLayersFailed(layersKey)} />
                    </div>
                  ))
                ) : screen.backgroundMedia.media.kind === 'image_url' ? (
                  <MotionPicture
                    key={screen.backgroundMedia.media.url}
                    video={screen.backgroundMedia.blurPx > 0 ? undefined : screen.backgroundMedia.media.video}
                    className="phone-bg-img"
                    picture={(onSettled) => (
                      <img
                        src={screen.backgroundMedia?.media.kind === 'image_url' ? screen.backgroundMedia.media.url : ''}
                        alt=""
                        width={device.width}
                        height={device.height}
                        className="phone-bg-img"
                        onLoad={onSettled}
                        onError={onSettled}
                      />
                    )}
                  />
                ) : (
                  <div className="phone-bg-vector-fill">
                    <MediaRenderer media={screen.backgroundMedia.media} theme={theme} />
                  </div>
                )}
              </div>
              <div
                className="phone-bg-scrim"
                style={{
                  background: mediaShadeCss(screen.backgroundMedia.overlayOpacity),
                }}
              />
            </div>
          )}

          {decor && decor.pattern !== 'none' && <DecorLayer key={`pattern-${screen.id}`} part="pattern" decor={decor} {...layer} />}
          {decor && decor.items.length > 0 && !(interactive && session.completed) && (
            <DecorLayer key={`decor-${screen.id}-${animationReplayKey}`} part="stickers" decor={decor} {...layer} />
          )}

          {/* OS Status Bar */}
          <div ref={statusBarRef} className={`os-statusbar ${device.platform}`} style={{ height: device.top }} aria-hidden="true">
            <span className="os-time">{device.platform === 'ios' ? '9:41' : '12:00'}</span>
            {device.cutout !== 'none' && <div className={`os-cutout is-${device.cutout}`} />}
            <div className="os-indicators">
              <span className="os-signal">5G</span>
              <span className="os-battery">
                <span className="os-battery-fill" />
              </span>
            </div>
          </div>

          <div className="sr-only" aria-live="polite">
            {interactive && session.completed
              ? 'Onboarding flow completed'
              : `Viewing screen: ${screen.name}`}
          </div>

          {interactive && session.completed ? (
            <div className="phone-complete">
              <div className="phone-emoji" aria-hidden="true">
                🎉
              </div>
              <h3 className="phone-complete-title">Onboarding Complete</h3>
              <p className="phone-complete-sub" style={{ color: theme.textSecondary }}>
                Your app receives <code translate="no">onComplete(answers)</code> and takes over
                from here.
              </p>
              <pre className="answers-dump" translate="no">
                {JSON.stringify(answers, null, 2)}
              </pre>
              <button
                type="button"
                className="phone-cta"
                style={{
                  backgroundColor: theme.primary,
                  color: theme.primaryText,
                  borderRadius: theme.radius,
                }}
                onClick={() => setSession(createFlowSession(flow))}
              >
                Restart Walkthrough
              </button>
            </div>
          ) : (
            <>
              {/* Selectable Top Navigation Header (with left/center/right header slot elements) */}
              <div
                data-slot="header"
                className={`phone-topbar ${canDirectSelect ? 'selectable-zone' : ''} ${
                  canDirectSelect && selection.kind === 'header' ? 'zone-selected' : ''
                }`}
                onClick={(e) => selectZone(e, { kind: 'header' })}
              >
                {canDirectSelect && selection.kind === 'header' && (
                  <span className="zone-pill">Header &amp; Progress</span>
                )}
                <div className="phone-topbar-left">
                  {showBuiltInBack && (
                    <button
                      type="button"
                      className="phone-ghost-btn"
                      aria-label="Back"
                      style={{ color: quietInk }}
                      onClick={(e) => {
                        if (canDirectSelect) {
                          selectZone(e, { kind: 'header' });
                          return;
                        }
                        handleBack();
                      }}
                    >
                      {theme.backStyle === 'chevron' || theme.backStyle === 'round' ? (
                        <span
                          className={`back-mark ${theme.backStyle === 'round' ? 'is-round' : ''}`}
                          style={{ color: ink ?? theme.textPrimary, backgroundColor: theme.backStyle === 'round' ? (ink ? seeThrough(ink, 20) : theme.surface) : undefined }}
                        />
                      ) : (
                        'Back'
                      )}
                    </button>
                  )}
                  {headerLeftBlocks.map((block) => (
                    <PreviewBlock
                      key={block.id}
                      block={block}
                      slot="header"
                      screenReplayBase={screenReplayBase}
                      colorMode={activeColorMode}
                      theme={theme}
                      ink={ink}
                      answers={answers}
                      interactive={interactive}
                      canDirectSelect={canDirectSelect}
                      isSelected={
                        canDirectSelect &&
                        selection.kind === 'block' &&
                        selection.blockId === block.id
                      }
                      onSelect={(e) => selectZone(e, { kind: 'block', blockId: block.id })}
                      onFocusSelect={() => onSelectTarget?.({ kind: 'block', blockId: block.id })}
                      onStartDrag={(e) =>
                        startDrag(
                          e,
                          { kind: 'block', blockId: block.id },
                          block.layout?.offsetX ?? 0,
                          block.layout?.offsetY ?? 0,
                          'header',
                        )
                      }
                      onMoveDrag={moveDrag}
                      onEndDrag={endDrag}
                      onCancelDrag={cancelDrag}
                      onKeyDown={(e) => handleElementKeyDown(e, { kind: 'block', blockId: block.id })}
                      t={t}
                      onSetAnswer={setAnswer}
                      onNext={handleNext}
                      onTriggerAction={handleElementAction}
                    />
                  ))}
                </div>

                <div className="phone-topbar-center">
                  {headerCenterBlocks.length > 0 ? (
                    headerCenterBlocks.map((block) => (
                      <PreviewBlock
                        key={block.id}
                        block={block}
                        slot="header"
                        screenReplayBase={screenReplayBase}
                        colorMode={activeColorMode}
                        theme={theme}
                        ink={ink}
                        answers={answers}
                        interactive={interactive}
                        canDirectSelect={canDirectSelect}
                        isSelected={
                          canDirectSelect &&
                          selection.kind === 'block' &&
                          selection.blockId === block.id
                        }
                        onSelect={(e) => selectZone(e, { kind: 'block', blockId: block.id })}
                        onFocusSelect={() => onSelectTarget?.({ kind: 'block', blockId: block.id })}
                        onStartDrag={(e) =>
                          startDrag(
                            e,
                            { kind: 'block', blockId: block.id },
                            block.layout?.offsetX ?? 0,
                            block.layout?.offsetY ?? 0,
                            'header',
                          )
                        }
                        onMoveDrag={moveDrag}
                        onEndDrag={endDrag}
                        onCancelDrag={cancelDrag}
                        onKeyDown={(e) => handleElementKeyDown(e, { kind: 'block', blockId: block.id })}
                        t={t}
                        onSetAnswer={setAnswer}
                        onNext={handleNext}
                        onTriggerAction={handleElementAction}
                      />
                    ))
                  ) : screen.showProgress ? (
                    <div
                      className="phone-progress-track"
                      style={{ backgroundColor: ink ? seeThrough(ink, 20) : theme.surface }}
                      role="progressbar"
                      aria-valuemin={0}
                      aria-valuemax={100}
                      aria-valuenow={Math.round(progress * 100)}
                      aria-label="Onboarding progress"
                    >
                      <div
                        className="phone-progress-fill"
                        style={{
                          width: `${Math.round(progress * 100)}%`,
                          backgroundColor: ink ?? theme.primary,
                        }}
                      />
                    </div>
                  ) : null}
                </div>

                <div className="phone-topbar-right">
                  {headerRightBlocks.map((block) => (
                    <PreviewBlock
                      key={block.id}
                      block={block}
                      slot="header"
                      screenReplayBase={screenReplayBase}
                      colorMode={activeColorMode}
                      theme={theme}
                      ink={ink}
                      answers={answers}
                      interactive={interactive}
                      canDirectSelect={canDirectSelect}
                      isSelected={
                        canDirectSelect &&
                        selection.kind === 'block' &&
                        selection.blockId === block.id
                      }
                      onSelect={(e) => selectZone(e, { kind: 'block', blockId: block.id })}
                      onFocusSelect={() => onSelectTarget?.({ kind: 'block', blockId: block.id })}
                      onStartDrag={(e) =>
                        startDrag(
                          e,
                          { kind: 'block', blockId: block.id },
                          block.layout?.offsetX ?? 0,
                          block.layout?.offsetY ?? 0,
                          'header',
                        )
                      }
                      onMoveDrag={moveDrag}
                      onEndDrag={endDrag}
                      onCancelDrag={cancelDrag}
                      onKeyDown={(e) => handleElementKeyDown(e, { kind: 'block', blockId: block.id })}
                      t={t}
                      onSetAnswer={setAnswer}
                      onNext={handleNext}
                      onTriggerAction={handleElementAction}
                    />
                  ))}
                  {screen.skipAllowed && (
                    <button
                      type="button"
                      className="phone-ghost-btn"
                      style={{ color: quietInk }}
                      onClick={(e) => {
                        if (canDirectSelect) {
                          selectZone(e, { kind: 'header' });
                          return;
                        }
                        handleNext();
                      }}
                    >
                      Skip
                    </button>
                  )}
                </div>
              </div>

              {/* Composable Independent Body Layers */}
              <div
                ref={bodyRef}
                key={`${screen.id}-${screen.animation?.transition ?? 'none'}-${animationReplayKey}`}
                data-slot="body"
                className={`phone-body ${animClass}`}
                style={{
                  animationDuration: animDuration,
                  animationTimingFunction: animEasing,
                }}
              >
                <div ref={contentRef} className="phone-body-content" style={{ justifyContent, gap: `${screen.contentGap ?? 12}px` }}>
                {bodyBlocks.map((block) => {
                  const isBlockSelected =
                    canDirectSelect && selection.kind === 'block' && selection.blockId === block.id;
                  return (
                    <PreviewBlock
                      key={block.id}
                      block={block}
                      slot="body"
                      screenReplayBase={screenReplayBase}
                      colorMode={activeColorMode}
                      theme={theme}
                      ink={ink}
                      answers={answers}
                      interactive={interactive}
                      canDirectSelect={canDirectSelect}
                      isSelected={isBlockSelected}
                      onSelect={(e) => selectZone(e, { kind: 'block', blockId: block.id })}
                      onFocusSelect={() => onSelectTarget?.({ kind: 'block', blockId: block.id })}
                      onStartDrag={(e) =>
                        startDrag(
                          e,
                          { kind: 'block', blockId: block.id },
                          block.layout?.offsetX ?? 0,
                          block.layout?.offsetY ?? 0,
                          'body',
                        )
                      }
                      onMoveDrag={moveDrag}
                      onEndDrag={endDrag}
                      onCancelDrag={cancelDrag}
                      onKeyDown={(e) => handleElementKeyDown(e, { kind: 'block', blockId: block.id })}
                      t={t}
                      onSetAnswer={setAnswer}
                      onNext={handleNext}
                      onTriggerAction={handleElementAction}
                    />
                  );
                })}
                </div>
              </div>

              {/* Selectable & Draggable Footer Dock (Custom Footer Blocks + Built-In CTA) */}
              {showFooterRegion && (
                <div ref={footerRef} data-slot="footer" className="phone-footer">
                  {footerBlocks.map((block) => {
                    const isBlockSelected =
                      canDirectSelect && selection.kind === 'block' && selection.blockId === block.id;
                    return (
                      <PreviewBlock
                        key={block.id}
                        block={block}
                        slot="footer"
                        screenReplayBase={screenReplayBase}
                        colorMode={activeColorMode}
                        theme={theme}
                        ink={ink}
                        answers={answers}
                        interactive={interactive}
                        canDirectSelect={canDirectSelect}
                        isSelected={isBlockSelected}
                        onSelect={(e) => selectZone(e, { kind: 'block', blockId: block.id })}
                        onFocusSelect={() => onSelectTarget?.({ kind: 'block', blockId: block.id })}
                        onStartDrag={(e) =>
                          startDrag(
                            e,
                            { kind: 'block', blockId: block.id },
                            block.layout?.offsetX ?? 0,
                            block.layout?.offsetY ?? 0,
                            'footer',
                          )
                        }
                        onMoveDrag={moveDrag}
                        onEndDrag={endDrag}
                        onCancelDrag={cancelDrag}
                        onKeyDown={(e) => handleElementKeyDown(e, { kind: 'block', blockId: block.id })}
                        t={t}
                        onSetAnswer={setAnswer}
                        onNext={handleNext}
                        onTriggerAction={handleElementAction}
                      />
                    );
                  })}

                  {!screen.hideCta && (
                    <div className="phone-footer-cta-row" style={{ justifyContent: ctaJustify, position: 'relative', zIndex: 0 }}>
                      <div
                        data-drag-id="cta"
                        data-moves="cta"
                        className={`cta-wrap ${canDirectSelect ? 'selectable-zone' : ''} ${
                          canDirectSelect && selection.kind === 'cta' ? 'zone-selected' : ''
                        }`}
                        style={{
                          width:
                            ctaStyle?.widthMode === 'fixed' && ctaStyle.widthPx
                              ? `${ctaStyle.widthPx}px`
                              : ctaStyle?.widthMode === 'hug'
                                ? 'auto'
                                : '100%',
                          transform: buildElementTransform({
                            offsetX: ctaStyle?.offsetX ?? 0,
                            offsetY: ctaStyle?.offsetY ?? 0,
                          }),
                        }}
                        onClick={(e) => selectZone(e, { kind: 'cta' })}
                      >
                        {canDirectSelect && (
                          <button
                            type="button"
                            className="zone-move-btn"
                            aria-label="Move Primary CTA (arrow keys nudge)"
                            onClick={(e) => selectZone(e, { kind: 'cta' })}
                            onFocus={() => onSelectTarget?.({ kind: 'cta' })}
                            onKeyDown={(e) => handleElementKeyDown(e, { kind: 'cta' })}
                            onPointerDown={(e) =>
                              startDrag(
                                e,
                                { kind: 'cta' },
                                ctaStyle?.offsetX ?? 0,
                                ctaStyle?.offsetY ?? 0,
                                'cta',
                              )
                            }
                            onPointerMove={moveDrag}
                            onPointerUp={endDrag}
                            onPointerCancel={cancelDrag}
                          />
                        )}
                        {canDirectSelect && selection.kind === 'cta' && (
                          <div className="zone-pill-bar">
                            <span
                              className="zone-drag-handle"
                              title="Drag to move CTA"
                              onPointerDown={(e) =>
                                startDrag(
                                  e,
                                  { kind: 'cta' },
                                  ctaStyle?.offsetX ?? 0,
                                  ctaStyle?.offsetY ?? 0,
                                  'cta',
                                )
                              }
                              onPointerMove={moveDrag}
                              onPointerUp={endDrag}
                              onPointerCancel={cancelDrag}
                            >
                              ⋮⋮ {modePillPrefix}CTA
                              {(ctaStyle?.offsetX ?? 0) !== 0 || (ctaStyle?.offsetY ?? 0) !== 0
                                ? ` (${ctaStyle?.offsetX ?? 0}, ${ctaStyle?.offsetY ?? 0})`
                                : ''}
                            </span>
                          </div>
                        )}
                        <ElementMotionShell
                          animation={ctaStyle?.animation}
                          replayKey={`cta-${screenReplayBase}-${ctaStyle?.animation?.entrance ?? 'none'}-${ctaStyle?.animation?.durationMs ?? 0}-${ctaStyle?.animation?.delayMs ?? 0}-${ctaStyle?.animation?.easing ?? 'ease_out'}`}
                        >
                          <button
                            type="button"
                            tabIndex={canDirectSelect ? -1 : undefined}
                            disabled={interactive && !canContinue}
                            onClick={(e) => {
                              if (canDirectSelect) {
                                selectZone(e, { kind: 'cta' });
                                return;
                              }
                              // A second tap doesn't wait for the interaction to end.
                              if (!ctaInteraction || !playInteraction(ctaInteraction)) handleNext();
                            }}
                            className="phone-cta"
                            style={{
                              backgroundColor: ctaStyle?.backgroundColor ?? theme.primary,
                              color: ctaStyle?.textColor ?? theme.primaryText,
                              ...lettersOf(fontFiles, headingFont(theme), 700, ctaStyle?.textStyle),
                              borderRadius: ctaStyle?.cornerRadius ?? theme.radius,
                              height: `${ctaStyle?.heightPx ?? 52}px`,
                              paddingInline: ctaStyle?.widthMode === 'hug' ? 28 : 16,
                              opacity:
                                ((ctaStyle?.opacity ?? 100) / 100) *
                                (interactive && !canContinue ? 0.45 : 1),
                              ...buildEffectStyle(ctaStyle?.effect),
                            }}
                          >
                            {inCase(t(screen.ctaLabel), ctaStyle?.textStyle?.case)}
                          </button>
                        </ElementMotionShell>
                      </div>
                    </div>
                  )}
                </div>
              )}
            </>
          )}

          {canDirectSelect && (
            <>
              {showGrid && <div className="drag-grid" aria-hidden="true" />}
              <div ref={coordReadoutRef} className="drag-coord-readout tabular" aria-hidden="true" />
            </>
          )}

          {interactive && !session.completed && decor?.items.map((item) => {
            const interaction = interactionForTap(screen, item.id) ?? interactionForHold(screen, item.id);
            if (!interaction) return null;
            const side = Math.max(44, item.size);
            return (
              <TouchArea
                key={item.id}
                label={interaction.label ?? (interactionEnd(interaction) === 'none' ? 'Play' : 'Continue')}
                style={{ left: `${item.x}%`, top: `${item.y}%`, width: side, height: side, marginLeft: -side / 2, marginTop: -side / 2 }}
                onTap={tapOn(item.id)}
                onHold={holdOn(item.id)}
              />
            );
          })}

          <div ref={bottomBarRef} className="os-bottom-bar" style={{ height: device.bottom }} aria-hidden="true">
            {device.bottom > 0 && <div className={`os-home-pill ${device.platform}`} />}
          </div>
          </TapsThroughContext.Provider>
          </HoldContext.Provider>
          </TapContext.Provider>
        </div>
      </div>
      {shake && <button type="button" className="ghost-sm-btn phone-shake" onClick={shake}>Shake the phone</button>}
      {selectedBlock && !shapeTool && (
        <SelectionBox
          key={selectedBlock.id}
          block={selectedBlock}
          screenRef={phoneScreenRef}
          scale={scale}
          label={`${modePillPrefix}${getDragAccessibleLabel(selectedBlock)}`}
          onStartDrag={(e) =>
            startDrag(
              e,
              { kind: 'block', blockId: selectedBlock.id },
              selectedBlock.layout?.offsetX ?? 0,
              selectedBlock.layout?.offsetY ?? 0,
              selectedBlock.slot ?? 'body',
            )
          }
          onMoveDrag={moveDrag}
          onEndDrag={endDrag}
          onCancelDrag={cancelDrag}
          onPick={(e) => {
            e.stopPropagation();
            if (suppressClickRef.current) return;
            const id = elementAt(e.clientX, e.clientY);
            if (id && id !== selectedBlock.id) onSelectTarget?.(id === 'cta' ? { kind: 'cta' } : { kind: 'block', blockId: id });
          }}
          onChange={(change) => setResizing(change && { blockId: selectedBlock.id, change })}
          onCommit={(change) => onChangeElement?.(selectedBlock.id, change)}
        />
      )}
      {canDirectSelect && <div ref={guidesRef} className="drag-guides" aria-hidden="true" />}
      {canDirectSelect && shapeTool && onDrawShape && (
        <DrawSurface key={shapeTool} kind={shapeTool} contentRef={contentRef} scale={scale} theme={theme} onDraw={onDrawShape} />
      )}
    </div>
    </FontFiles>
  );
});

function PreviewBlock({
  block,
  slot,
  screenReplayBase,
  colorMode,
  theme,
  ink,
  answers,
  interactive,
  canDirectSelect,
  isSelected,
  onSelect,
  onFocusSelect,
  onStartDrag,
  onMoveDrag,
  onEndDrag,
  onCancelDrag,
  onKeyDown,
  t,
  onSetAnswer,
  onNext,
  onTriggerAction: runAction,
}: {
  block: Block;
  slot: BlockSlot;
  screenReplayBase: string;
  colorMode: ColorMode;
  theme: Theme;
  /** The screen's color for text that isn't on a card. */
  ink?: string;
  answers: AnswerMap;
  interactive: boolean;
  canDirectSelect: boolean;
  isSelected: boolean;
  onSelect: (e: React.MouseEvent) => void;
  onFocusSelect: () => void;
  onStartDrag: (e: React.PointerEvent) => void;
  onMoveDrag: (e: React.PointerEvent) => void;
  onEndDrag: (e: React.PointerEvent) => void;
  onCancelDrag: (e: React.PointerEvent) => void;
  onKeyDown: (e: React.KeyboardEvent) => void;
  t: (s: string) => string;
  onSetAnswer: (key: string, val: string | string[] | number | boolean) => void;
  onNext: (override?: AnswerMap) => void;
  onTriggerAction: (action: ElementAction, opts?: { url?: string }) => void;
}) {
  const tap = useContext(TapContext)(block.id);
  const hold = useContext(HoldContext)(block.id);
  const holdProps = useHold(hold);
  const press = tap ?? hold;
  const tapsThrough = useContext(TapsThroughContext)(block);
  // A button starts its interaction itself, instead of its own action.
  const hasOwnTap = block.type === 'button' || block.type === 'icon';
  const onTriggerAction: typeof runAction = (action, opts) => (tap && hasOwnTap ? tap() : runAction(action, opts));
  const fontFiles = useContext(FontFiles);
  const [loaderStep, setLoaderStep] = useState(0);

  useEffect(() => {
    if (block.type !== 'loader') return;
    setLoaderStep(0);
    const stepMs = Math.max(400, Math.floor(block.durationMs / block.steps.length));
    const interval = setInterval(() => {
      setLoaderStep((prev) => Math.min(prev + 1, block.steps.length));
    }, stepMs);
    const timer =
      interactive && block.autoAdvance
        ? setTimeout(() => onNext(), block.durationMs)
        : undefined;
    return () => {
      clearInterval(interval);
      if (timer) clearTimeout(timer);
    };
  }, [block.id, interactive]);

  const layout = block.layout;
  const ox = layout?.offsetX ?? 0;
  const oy = layout?.offsetY ?? 0;
  const vAlign = layout?.verticalAlign ?? 'flow';
  const isPinned = slot === 'body' && vAlign !== 'flow';
  const shape = block.type === 'spacer' ? block.shape : undefined;
  // A shape has its own size, whatever the layout says.
  const widthMode = shape ? 'fixed' : layout?.widthMode;
  const widthPx = shape ? shape.width + 2 * (layout?.paddingX ?? 0) : layout?.widthPx;
  const inHeader = slot === 'header';

  const horizontalPinPos: React.CSSProperties = isPinned
    ? widthMode === 'fixed' || widthMode === 'hug'
      ? layout?.horizontalAlign === 'left'
        ? { left: 22 }
        : layout?.horizontalAlign === 'right'
          ? { right: 22 }
          : { left: '50%' }
      : { left: 22, right: 22 }
    : {};

  const isHorizCenteredPin =
    isPinned &&
    (widthMode === 'fixed' || widthMode === 'hug') &&
    layout?.horizontalAlign === 'center';
  const isVertCenteredPin = isPinned && vAlign === 'center';

  const blockStyle: React.CSSProperties = {
    opacity: layout ? layout.opacity / 100 : 1,
    paddingInline: layout?.paddingX ?? 0,
    paddingBlock: layout?.paddingY ?? 0,
    zIndex: elementLayer(block),
    ...(shape ? { flexShrink: 0 } : {}),
    // Shapes and spaces never take the taps of what's under them.
    ...(block.type === 'spacer' && !canDirectSelect && !press ? { pointerEvents: 'none' } : {}),
    ...(inHeader
      ? {
          width:
            widthMode === 'fixed' && widthPx
              ? `${widthPx}px`
              : 'fit-content',
          flexShrink: 0,
        }
      : isPinned
        ? {
            position: 'absolute',
            ...(vAlign === 'top' ? { top: 26 } : vAlign === 'bottom' ? { bottom: 18 } : { top: '50%' }),
            ...horizontalPinPos,
            width:
              widthMode === 'fixed' && widthPx
                ? `${widthPx}px`
                : widthMode === 'hug'
                  ? 'fit-content'
                  : 'auto',
          }
        : {
              width:
              widthMode === 'fixed' && widthPx
                ? `${widthPx}px`
                : widthMode === 'hug'
                  ? 'fit-content'
                  : '100%',
            alignSelf:
              layout?.horizontalAlign === 'left'
                ? 'flex-start'
                : layout?.horizontalAlign === 'right'
                  ? 'flex-end'
                  : 'center',
          }),
    transform: buildElementTransform({
      centerXPin: isHorizCenteredPin,
      centerYPin: isVertCenteredPin,
      offsetX: ox,
      offsetY: oy,
    }),
    ...buildEffectStyle(layout?.effect),
  };

  const cardFx = buildEffectStyle(theme.cardEffect);
  const cardSurface = layout?.backgroundColor ?? theme.surface;
  const cardBorder = layout?.borderColor ?? theme.border;
  const elText = layout?.textColor ?? theme.textPrimary;
  const elAccent = layout?.accentColor ?? theme.accent;

  // Text that lies on the screen itself, not on a card.
  const openText = layout?.textColor ?? ink ?? theme.textPrimary;
  const openMuted = ink ? seeThrough(ink, 84) : theme.textSecondary;
  // The theme's accent may not show on a screen with its own color.
  const markColor = layout?.accentColor ?? ink ?? theme.accent;
  const openTrack = ink ? seeThrough(ink, 20) : cardSurface;
  const look = { theme, surface: cardSurface, border: cardBorder, text: elText, radius: layout?.cornerRadius ?? theme.radius, t };

  /** A quiz option as a tile with a big picture, or as a small pill. */
  const optionTile = (option: QuizOption, display: 'tiles' | 'chips', active: boolean, role: 'radio' | 'checkbox', pick: () => void) => {
    const chip = display === 'chips';
    const art = option.sticker ?? option.emoji;
    return (
      <button
        key={option.id}
        type="button"
        role={role}
        aria-checked={active}
        className={chip ? 'blk-chip' : 'blk-tile'}
        style={{
          backgroundColor: active ? theme.surfaceActive : cardSurface,
          borderColor: active ? theme.primary : cardBorder,
          borderRadius: chip ? undefined : look.radius + 4,
          color: elText,
        }}
        onClick={(e) => (canDirectSelect ? onSelect(e) : pick())}
      >
        {art && <Sticker sticker={art} size={chip ? 24 : 92} outline={!chip && Boolean(option.sticker) && !isCutout(art)} />}
        <span className="blk-opt-label">{t(option.label)}</span>
        {option.subtitle && !chip && <span className="blk-opt-sub" style={{ color: theme.textSecondary }}>{t(option.subtitle)}</span>}
        {active && !chip && <span className="blk-tile-check" aria-hidden="true" style={{ backgroundColor: theme.primary, color: theme.primaryText }}>✓</span>}
      </button>
    );
  };

  const inner = (() => {
    switch (block.type) {
      case 'heading': {
        const text = inCase(t(block.text), block.textStyle?.case);
        const highlight = inCase(block.highlight ?? '', block.textStyle?.case);
        const from = highlight ? text.indexOf(highlight) : -1;
        const marker = block.highlightColor ?? theme.accent;
        return (
          <h2
            className="blk-atomic-heading"
            style={{
              fontSize: `${block.displaySize ?? block.fontSize}px`,
              ...lettersOf(fontFiles, headingFont(theme), Number(block.fontWeight), block.textStyle),
              textAlign: block.align,
              color: block.textColor ?? openText,
              lineHeight: block.lineHeight,
            }}
          >
            {from >= 0 ? (
              <>
                {text.slice(0, from)}
                <mark style={{ ['--marker' as string]: marker, ['--marker-text' as string]: readableOn(marker) }}>{highlight}</mark>
                {text.slice(from + highlight.length)}
              </>
            ) : (
              text
            )}
          </h2>
        );
      }

      case 'subtext':
        return (
          <p
            className="blk-atomic-subtext"
            style={{
              fontSize: `${block.fontSize}px`,
              ...lettersOf(fontFiles, bodyFont(theme), Number(block.fontWeight), block.textStyle),
              textAlign: block.align,
              color: block.textColor ?? layout?.textColor ?? openMuted,
              lineHeight: block.lineHeight,
            }}
          >
            {inCase(t(block.text), block.textStyle?.case)}
          </p>
        );

      case 'badge':
        return (
          <div
            style={{
              display: 'flex',
              justifyContent:
                block.align === 'left'
                  ? 'flex-start'
                  : block.align === 'right'
                    ? 'flex-end'
                    : 'center',
            }}
          >
            <span
              className="blk-badge"
              style={{
                backgroundColor: block.bgColor ?? cardSurface,
                borderColor: block.borderColor ?? cardBorder,
                color: block.textColor ?? elAccent,
                ...lettersOf(fontFiles, bodyFont(theme), 700, block.textStyle),
              }}
            >
              {inCase(t(block.text), block.textStyle?.case)}
            </span>
          </div>
        );

      case 'media':
        return (
          <div
            className={block.fullBleed ? 'media-fullbleed-wrap' : undefined}
            style={{
              display: 'flex',
              justifyContent:
                block.align === 'left'
                  ? 'flex-start'
                  : block.align === 'right'
                    ? 'flex-end'
                    : 'center',
            }}
          >
            <PhoneFrame on={block.frame === 'phone'}>
              {block.sticker && stickerKind(block.sticker, STICKERS) !== 'none' ? (
                <Sticker sticker={block.sticker} size={block.stickerSize ?? 200} />
              ) : (
                <MediaRenderer media={block.media} theme={theme} />
              )}
            </PhoneFrame>
          </div>
        );

      case 'icon': {
        const bg =
          block.bgColor ??
          (block.variant === 'filled'
            ? theme.primary
            : block.variant === 'tinted'
              ? cardSurface
              : 'transparent');
        const fg =
          block.iconColor ??
          (block.variant === 'filled' ? theme.primaryText : elText);
        const border =
          block.borderColor ??
          (block.variant === 'outline' || block.variant === 'tinted' ? cardBorder : 'transparent');
        const radius =
          block.shape === 'circle' ? 999 : block.shape === 'rounded' ? 10 : 4;
        const justify =
          block.align === 'left'
            ? 'flex-start'
            : block.align === 'right'
              ? 'flex-end'
              : 'center';

        const btn = (
          <button
            type="button"
            className="blk-icon-btn"
            aria-label={block.label || block.icon}
            style={{
              minWidth: block.containerSize,
              height: block.containerSize,
              paddingInline: block.showLabel && block.label ? 12 : 0,
              borderRadius: radius,
              backgroundColor: bg,
              color: fg,
              border: border !== 'transparent' ? `1px solid ${border}` : '1px solid transparent',
            }}
            onClick={(e) => {
              if (canDirectSelect) {
                onSelect(e);
                return;
              }
              onTriggerAction(block.action, { url: block.url });
            }}
          >
            <IconShape url={block.iconUrl} name={block.icon} size={block.size} colorMode={colorMode} />
            {block.showLabel && block.label && (
              <span className="blk-icon-label">{t(block.label)}</span>
            )}
          </button>
        );

        if (inHeader) return btn;
        return (
          <div style={{ display: 'flex', justifyContent: justify, width: '100%' }}>
            {btn}
          </div>
        );
      }

      case 'switch': {
        const answerKey = block.answerKey ?? block.id;
        const isChecked =
          block.action === 'toggle_theme'
            ? colorMode === 'dark'
            : typeof answers[answerKey] === 'boolean'
              ? Boolean(answers[answerKey])
              : block.defaultChecked;

        const trackBg = isChecked
          ? block.activeTrackColor ?? theme.primary
          : block.inactiveTrackColor ?? cardBorder;
        const thumbBg = block.thumbColor ?? (isChecked ? theme.primaryText : '#FFFFFF');
        const textCol = block.textColor ?? elText;
        const surfaceBg = block.bgColor ?? cardSurface;
        const isCompact = block.compact || inHeader;

        const handleSwitchClick = (e: React.MouseEvent) => {
          if (canDirectSelect) {
            onSelect(e);
            return;
          }
          if (block.action === 'toggle_theme') {
            onTriggerAction('toggle_theme');
          } else {
            onSetAnswer(answerKey, !isChecked);
          }
        };

        const toggleTrack = (
          <span
            className={`blk-switch-track ${isChecked ? 'on' : ''} ${isCompact ? 'compact' : ''}`}
            style={{ backgroundColor: trackBg }}
            aria-hidden="true"
          >
            <span
              className="blk-switch-thumb"
              style={{ backgroundColor: thumbBg }}
            />
          </span>
        );

        if (isCompact) {
          const pill = (
            <button
              type="button"
              role="switch"
              aria-checked={isChecked}
              aria-label={t(block.label)}
              className="blk-switch-pill"
              style={{
                backgroundColor: surfaceBg,
                borderColor: cardBorder,
                color: textCol,
              }}
              onClick={handleSwitchClick}
            >
              {block.action === 'toggle_theme' && (
                <VectorIcon
                  name={isChecked ? 'moon' : 'sun'}
                  size={13}
                  colorMode={colorMode}
                />
              )}
              <span className="blk-switch-pill-label">{t(block.label)}</span>
              {toggleTrack}
            </button>
          );
          if (inHeader) return pill;
          return (
            <div
              style={{
                display: 'flex',
                justifyContent:
                  block.align === 'left'
                    ? 'flex-start'
                    : block.align === 'right'
                      ? 'flex-end'
                      : 'center',
                width: '100%',
              }}
            >
              {pill}
            </div>
          );
        }

        return (
          <button
            type="button"
            role="switch"
            aria-checked={isChecked}
            className="blk-switch-card"
            style={{
              backgroundColor: surfaceBg,
              borderColor: isChecked ? theme.primary : cardBorder,
              borderRadius: layout?.cornerRadius ?? theme.radius,
              color: textCol,
              ...cardFx,
            }}
            onClick={handleSwitchClick}
          >
            <div className="blk-switch-card-text">
              <div className="blk-opt-label" style={{ color: textCol }}>
                {t(block.label)}
              </div>
              {block.subtitle && (
                <div className="blk-opt-sub" style={{ color: theme.textSecondary }}>
                  {t(block.subtitle)}
                </div>
              )}
            </div>
            {toggleTrack}
          </button>
        );
      }

      case 'button': {
        const bg =
          block.bgColor ??
          (block.variant === 'primary'
            ? theme.primary
            : block.variant === 'secondary'
              ? cardSurface
              : 'transparent');
        const fg =
          block.textColor ??
          (block.variant === 'primary'
            ? theme.primaryText
            : block.variant === 'secondary'
              ? elText
              : theme.textSecondary);
        const btnBorder =
          block.borderColor ?? (block.variant === 'secondary' ? cardBorder : 'transparent');
        const btnSize = block.size ?? (inHeader ? 'sm' : 'md');
        const btnHeight =
          layout?.heightPx ?? (btnSize === 'sm' ? 32 : btnSize === 'lg' ? 52 : 44);
        const btnFontSize = btnSize === 'sm' ? 12.5 : btnSize === 'lg' ? 16 : 14.5;
        const btnPadX = btnSize === 'sm' ? 12 : 18;
        const iconSize = btnSize === 'sm' ? 13 : 16;

        const buttonEl = (
          <button
            type="button"
            className={`phone-cta blk-action-btn size-${btnSize}`}
            style={{
              backgroundColor: bg,
              color: fg,
              borderRadius: layout?.cornerRadius ?? (btnSize === 'sm' ? 999 : theme.radius),
              height: `${btnHeight}px`,
              fontSize: `${btnFontSize}px`,
              ...lettersOf(fontFiles, theme.headingFont ?? bodyFont(theme), 700, block.textStyle),
              paddingInline: btnPadX,
              width: inHeader || layout?.widthMode === 'hug' ? 'auto' : '100%',
              border: btnBorder !== 'transparent' ? `1px solid ${btnBorder}` : 'none',
            }}
            onClick={(e) => {
              if (canDirectSelect) {
                onSelect(e);
                return;
              }
              onTriggerAction(block.action, { url: block.url });
            }}
          >
            {(block.icon || block.iconUrl) && (
              <IconShape url={block.iconUrl} name={block.icon} size={iconSize} colorMode={colorMode} />
            )}
            <span>{inCase(t(block.label), block.textStyle?.case)}</span>
          </button>
        );

        if (inHeader || !block.align || layout?.widthMode !== 'hug') {
          return buttonEl;
        }
        return (
          <div
            style={{
              display: 'flex',
              justifyContent:
                block.align === 'left'
                  ? 'flex-start'
                  : block.align === 'right'
                    ? 'flex-end'
                    : 'center',
              width: '100%',
            }}
          >
            {buttonEl}
          </div>
        );
      }

      case 'spacer':
        if (shape) return <ShapeArt shape={shape} theme={theme} />;
        return (
          <div
            style={{
              height: `${block.heightPx}px`,
              display: 'flex',
              alignItems: 'center',
            }}
          >
            {block.showDivider ? (
              <div
                style={{
                  width: '100%',
                  height: 1,
                  backgroundColor: block.dividerColor ?? cardBorder,
                }}
              />
            ) : canDirectSelect ? (
              <div className="spacer-guide" />
            ) : null}
          </div>
        );

      case 'hero':
        return (
          <div
            className="blk-hero"
            style={{
              textAlign: block.align,
              alignItems:
                block.align === 'left'
                  ? 'flex-start'
                  : block.align === 'right'
                    ? 'flex-end'
                    : 'center',
            }}
          >
            {block.badge && (
              <span
                className="blk-badge"
                style={{
                  backgroundColor: cardSurface,
                  borderColor: cardBorder,
                  color: elAccent,
                }}
              >
                {t(block.badge)}
              </span>
            )}
            {block.media ? (
              <MediaRenderer media={block.media} theme={theme} />
            ) : (
              block.emoji && (
                <div className="phone-emoji" aria-hidden="true">
                  {block.emoji}
                </div>
              )
            )}
            <h2 className="blk-title" style={{ color: openText }}>
              {t(block.title)}
            </h2>
            {block.subtitle && (
              <p className="blk-subtitle" style={{ color: openMuted }}>
                {t(block.subtitle)}
              </p>
            )}
          </div>
        );

      case 'quiz_single': {
        const selected = answers[block.answerKey];
        const display = block.display ?? 'list';
        return (
          <div className="blk-stack">
            {block.question ? (
              <h2 className="blk-title" style={{ color: openText }}>
                {t(block.question)}
              </h2>
            ) : null}
            {block.subtitle ? (
              <p className="blk-subtitle" style={{ color: openMuted }}>
                {t(block.subtitle)}
              </p>
            ) : null}
            <div className={`blk-options ${display === 'list' ? '' : `is-${display}`}`} role="radiogroup" aria-label={block.question || 'Quiz options'}>
              {block.options.map((opt) => {
                const active = selected === opt.id;
                const pick = () => {
                  onSetAnswer(block.answerKey, opt.id);
                  if (interactive && block.autoAdvance) onNext({ ...answers, [block.answerKey]: opt.id });
                };
                if (display !== 'list') return optionTile(opt, display, active, 'radio', pick);
                return (
                  <button
                    key={opt.id}
                    type="button"
                    role="radio"
                    aria-checked={active}
                    onClick={(e) => {
                      if (canDirectSelect) {
                        onSelect(e);
                        return;
                      }
                      pick();
                    }}
                    className="blk-option"
                    style={{
                      backgroundColor: active ? theme.surfaceActive : cardSurface,
                      borderColor: active ? theme.primary : cardBorder,
                      borderRadius: layout?.cornerRadius ?? theme.radius,
                      color: elText,
                      ...cardFx,
                    }}
                  >
                    {opt.sticker ? <Sticker sticker={opt.sticker} size={36} /> : opt.emoji && (
                      <span className="blk-opt-emoji" aria-hidden="true">
                        {opt.emoji}
                      </span>
                    )}
                    <div className="blk-opt-text">
                      <div className="blk-opt-label">{t(opt.label)}</div>
                      {opt.subtitle && (
                        <div className="blk-opt-sub" style={{ color: theme.textSecondary }}>
                          {t(opt.subtitle)}
                        </div>
                      )}
                    </div>
                  </button>
                );
              })}
            </div>
          </div>
        );
      }

      case 'quiz_multi': {
        const selected = Array.isArray(answers[block.answerKey])
          ? (answers[block.answerKey] as string[])
          : [];
        const toggle = (id: string) => {
          const next = selected.includes(id)
            ? selected.filter((x) => x !== id)
            : [...selected, id];
          onSetAnswer(block.answerKey, next);
        };
        const display = block.display ?? 'list';
        return (
          <div className="blk-stack">
            {block.question ? (
              <h2 className="blk-title" style={{ color: openText }}>
                {t(block.question)}
              </h2>
            ) : null}
            {block.subtitle ? (
              <p className="blk-subtitle" style={{ color: openMuted }}>
                {t(block.subtitle)}
              </p>
            ) : null}
            <div className={`blk-options ${display === 'list' ? '' : `is-${display}`}`} role="group" aria-label={block.question || 'Multi select options'}>
              {block.options.map((opt) => {
                const active = selected.includes(opt.id);
                if (display !== 'list') return optionTile(opt, display, active, 'checkbox', () => toggle(opt.id));
                return (
                  <button
                    key={opt.id}
                    type="button"
                    role="checkbox"
                    aria-checked={active}
                    onClick={(e) => {
                      if (canDirectSelect) {
                        onSelect(e);
                        return;
                      }
                      toggle(opt.id);
                    }}
                    className="blk-option"
                    style={{
                      backgroundColor: active ? theme.surfaceActive : cardSurface,
                      borderColor: active ? theme.primary : cardBorder,
                      borderRadius: layout?.cornerRadius ?? theme.radius,
                      color: elText,
                      ...cardFx,
                    }}
                  >
                    {opt.sticker ? <Sticker sticker={opt.sticker} size={36} /> : opt.emoji && (
                      <span className="blk-opt-emoji" aria-hidden="true">
                        {opt.emoji}
                      </span>
                    )}
                    <div className="blk-opt-text">
                      <div className="blk-opt-label">{t(opt.label)}</div>
                      {opt.subtitle && (
                        <div className="blk-opt-sub" style={{ color: theme.textSecondary }}>
                          {t(opt.subtitle)}
                        </div>
                      )}
                    </div>
                    <span
                      aria-hidden="true"
                      style={{ color: active ? elAccent : theme.textSecondary }}
                    >
                      {active ? '✓' : '○'}
                    </span>
                  </button>
                );
              })}
            </div>
          </div>
        );
      }

      case 'text_input':
        return (
          <div className="blk-stack">
            {block.label ? (
              <label className="blk-title" htmlFor={`preview-input-${block.id}`} style={{ color: openText }}>
                {t(block.label)}
              </label>
            ) : null}
            {block.subtitle ? (
              <p className="blk-subtitle" style={{ color: openMuted }}>
                {t(block.subtitle)}
              </p>
            ) : null}
            {block.picker ? (
              <NumberPickerPreview
                picker={block.picker}
                answer={answers[block.answerKey]}
                label={block.label ? t(block.label) : block.placeholder}
                colors={{ text: openText, muted: openMuted, accent: markColor, track: openTrack }}
                onChange={(value) => onSetAnswer(block.answerKey, value)}
              />
            ) : <input
              id={`preview-input-${block.id}`}
              name={block.answerKey}
              autoComplete="off"
              className="blk-input"
              placeholder={block.placeholder}
              value={
                typeof answers[block.answerKey] === 'string'
                  ? (answers[block.answerKey] as string)
                  : ''
              }
              onChange={(e) => onSetAnswer(block.answerKey, e.target.value)}
              style={{
                backgroundColor: cardSurface,
                borderColor: cardBorder,
                color: elText,
                borderRadius: layout?.cornerRadius ?? theme.radius,
              }}
            />}
          </div>
        );

      case 'social_proof':
        if (block.display && block.display !== 'list') {
          return (
            <div className="blk-stack" style={{ gap: 18 }}>
              <div className="big-rating" style={{ color: openText }}>
                <strong>{block.rating.toFixed(1)}</strong>
                <span aria-hidden="true" style={{ color: markColor }}>{'★'.repeat(Math.round(block.rating))}</span>
                <small style={{ color: openMuted }}>{block.ratingCountLabel}</small>
              </div>
              {block.headline ? <h2 className="blk-title" style={{ color: openText, textAlign: 'center' }}>{t(block.headline)}</h2> : null}
              <ReviewCards items={block.testimonials} layout={block.display} look={look} dots={openText} stars={elAccent} />
            </div>
          );
        }
        return (
          <div className="blk-stack">
            <div className="blk-rating" style={{ color: elAccent }}>
              {'★'.repeat(Math.round(block.rating))} {block.rating.toFixed(1)} ·{' '}
              {block.ratingCountLabel}
            </div>
            {block.headline ? (
              <h2 className="blk-title" style={{ color: openText }}>
                {t(block.headline)}
              </h2>
            ) : null}
            {block.testimonials.map((item, i) => (
              <div
                key={i}
                className="blk-testimonial"
                style={{
                  backgroundColor: cardSurface,
                  borderColor: cardBorder,
                  color: elText,
                  borderRadius: layout?.cornerRadius ?? theme.radius,
                  ...cardFx,
                }}
              >
                <p>“{t(item.quote)}”</p>
                <span style={{ color: theme.textSecondary }}>
                  — {item.author}
                  {item.role ? `, ${item.role}` : ''}
                </span>
              </div>
            ))}
          </div>
        );

      case 'loader':
        if (block.display === 'percent') {
          return (
            <PercentLoader
              durationMs={block.durationMs}
              title={block.title ? t(block.title) : undefined}
              step={t(block.steps[Math.min(loaderStep, block.steps.length - 1)] ?? '')}
              text={openText}
              muted={openMuted}
              accent={markColor}
              track={openTrack}
            />
          );
        }
        return (
          <div className="blk-stack" style={{ textAlign: 'center', alignItems: 'center' }}>
            {block.media && <MediaRenderer media={block.media} theme={theme} />}
            {block.title ? (
              <h2 className="blk-title" style={{ color: openText }}>
                {t(block.title)}
              </h2>
            ) : null}
            <div className="blk-options" style={{ width: '100%' }}>
              {block.steps.map((step, i) => {
                const done = i < loaderStep;
                return (
                  <div
                    key={i}
                    className="blk-option"
                    style={{
                      backgroundColor: cardSurface,
                      borderColor: done ? theme.primary : cardBorder,
                      color: elText,
                      borderRadius: layout?.cornerRadius ?? theme.radius,
                      ...cardFx,
                    }}
                  >
                    <span
                      aria-hidden="true"
                      style={{ color: done ? elAccent : theme.textSecondary }}
                    >
                      {done ? '✓' : '•'}
                    </span>
                    <span className="blk-opt-label">{t(step)}</span>
                  </div>
                );
              })}
            </div>
          </div>
        );

      case 'permission':
        return (
          <div className="blk-hero" style={{ alignItems: 'center', textAlign: 'center' }}>
            {block.media && <MediaRenderer media={block.media} theme={theme} />}
            {block.title ? (
              <h2 className="blk-title" style={{ color: openText }}>
                {t(block.title)}
              </h2>
            ) : null}
            {block.description ? (
              <p className="blk-subtitle" style={{ color: openMuted }}>
                {t(block.description)}
              </p>
            ) : null}
            <button
              type="button"
              className="phone-cta"
              style={{
                backgroundColor: layout?.backgroundColor ?? theme.primary,
                color: layout?.textColor ?? theme.primaryText,
                borderRadius: layout?.cornerRadius ?? theme.radius,
                height: 50,
                marginTop: 4,
                ...lettersOf(fontFiles, theme.headingFont ?? bodyFont(theme), 700),
              }}
              onClick={(e) => {
                if (canDirectSelect) {
                  onSelect(e);
                  return;
                }
                onNext();
              }}
            >
              {t(block.allowLabel)}
            </button>
            <button
              type="button"
              className="phone-ghost-btn"
              style={{ color: openMuted, marginTop: 2 }}
              onClick={(e) => {
                if (canDirectSelect) {
                  onSelect(e);
                  return;
                }
                onNext();
              }}
            >
              {t(block.skipLabel)}
            </button>
          </div>
        );

      case 'feature_list':
        return (
          <div className="blk-stack">
            {block.headline ? (
              <h2 className="blk-title" style={{ color: openText }}>
                {t(block.headline)}
              </h2>
            ) : null}
            {block.subtitle ? (
              <p className="blk-subtitle" style={{ color: openMuted }}>
                {t(block.subtitle)}
              </p>
            ) : null}
            {block.display && block.display !== 'list' ? (
              <FeatureCards items={block.items} layout={block.display} look={look} dots={openText} />
            ) : <div className="blk-options">
              {block.items.map((item) => (
                <div
                  key={item.id}
                  className="blk-option"
                  style={{
                    backgroundColor: cardSurface,
                    borderColor: cardBorder,
                    color: elText,
                    borderRadius: layout?.cornerRadius ?? theme.radius,
                    ...cardFx,
                  }}
                >
                  {item.sticker ? <Sticker sticker={item.sticker} size={44} /> : (
                    <span style={{ color: elAccent, fontSize: 18 }} aria-hidden="true">
                      {item.icon}
                    </span>
                  )}
                  <div className="blk-opt-text">
                    <div className="blk-opt-label">{t(item.title)}</div>
                    {item.description && (
                      <div className="blk-opt-sub" style={{ color: theme.textSecondary }}>
                        {t(item.description)}
                      </div>
                    )}
                  </div>
                </div>
              ))}
            </div>}
          </div>
        );

      case 'media_showcase':
        return (
          <div className="blk-hero" style={{ alignItems: 'center', textAlign: 'center' }}>
            <MediaRenderer media={block.media} theme={theme} />
            {block.captionBadge && (
              <span
                className="blk-badge"
                style={{
                  backgroundColor: cardSurface,
                  borderColor: cardBorder,
                  color: elAccent,
                }}
              >
                {t(block.captionBadge)}
              </span>
            )}
            {block.title ? (
              <h2 className="blk-title" style={{ color: openText }}>
                {t(block.title)}
              </h2>
            ) : null}
            {block.description ? (
              <p className="blk-subtitle" style={{ color: openMuted }}>
                {t(block.description)}
              </p>
            ) : null}
          </div>
        );

      case 'comparison':
        return (
          <div className="blk-stack">
            {block.headline ? (
              <h2 className="blk-title" style={{ color: openText }}>
                {t(block.headline)}
              </h2>
            ) : null}
            <div className="blk-options">
              {block.rows.map((row) => (
                <div
                  key={row.id}
                  className="blk-testimonial"
                  style={{
                    backgroundColor: cardSurface,
                    borderColor: cardBorder,
                    color: elText,
                    borderRadius: layout?.cornerRadius ?? theme.radius,
                    ...cardFx,
                  }}
                >
                  <div className="blk-opt-label">{t(row.metric)}</div>
                  <div className="cmp-pair">
                    <span style={{ color: theme.textSecondary }}>
                      {block.beforeLabel}: {row.before}
                    </span>
                    <span style={{ color: elAccent, fontWeight: 700 }}>
                      {block.afterLabel}: {row.after}
                    </span>
                  </div>
                </div>
              ))}
            </div>
          </div>
        );

      case 'paywall_handoff':
        return (
          <div className="blk-stack">
            {block.badge && (
              <span
                className="blk-badge"
                style={{
                  alignSelf: 'flex-start',
                  backgroundColor: cardSurface,
                  borderColor: cardBorder,
                  color: elAccent,
                }}
              >
                {t(block.badge)}
              </span>
            )}
            {block.headline ? (
              <h2 className="blk-title" style={{ color: openText }}>
                {t(block.headline)}
              </h2>
            ) : null}
            <div className="blk-options">
              {block.timeline.map((step) => (
                <div
                  key={step.id}
                  className="blk-option"
                  style={{
                    backgroundColor: cardSurface,
                    borderColor: cardBorder,
                    color: elText,
                    borderRadius: layout?.cornerRadius ?? theme.radius,
                    ...cardFx,
                  }}
                >
                  <span
                    className="timeline-day"
                    style={{ backgroundColor: theme.surfaceActive, color: elAccent }}
                  >
                    {step.day}
                  </span>
                  <div className="blk-opt-text">
                    <div className="blk-opt-label">{t(step.title)}</div>
                    <div className="blk-opt-sub" style={{ color: theme.textSecondary }}>
                      {t(step.subtitle)}
                    </div>
                  </div>
                </div>
              ))}
            </div>
          </div>
        );

      case 'custom':
        return (
          <div
            className="blk-testimonial"
            style={{
              backgroundColor: cardSurface,
              borderColor: cardBorder,
              color: elText,
              borderRadius: layout?.cornerRadius ?? theme.radius,
            }}
          >
            <strong translate="no">Custom Screen: {block.componentName}</strong>
            <p style={{ color: theme.textSecondary }}>Drawn by your app.</p>
          </div>
        );
    }
  })();

  const accessibleName = getDragAccessibleLabel(block);

  return (
    <div
      data-drag-id={block.id}
      data-center-x-pin={isHorizCenteredPin ? '1' : undefined}
      data-center-y-pin={isVertCenteredPin ? '1' : undefined}
      data-bleed={shape ? '1' : undefined}
      className={`block-zone ${canDirectSelect ? 'selectable-zone' : ''} ${
        isSelected ? 'zone-selected' : ''
      }`}
      style={tapsThrough ? { ...blockStyle, pointerEvents: 'none' } : blockStyle}
      onClick={onSelect}
    >
      {canDirectSelect && (
        <button
          type="button"
          className="zone-move-btn"
          aria-label={`Move ${accessibleName} (arrow keys nudge)`}
          onClick={onSelect}
          onFocus={onFocusSelect}
          onKeyDown={onKeyDown}
          onPointerDown={onStartDrag}
          onPointerMove={onMoveDrag}
          onPointerUp={onEndDrag}
          onPointerCancel={onCancelDrag}
        />
      )}
      <div
        data-moves={`block:${block.id}`}
        className={canDirectSelect ? 'zone-preview-inert' : press && !hasOwnTap ? 'phone-tappable' : undefined}
        inert={canDirectSelect ? true : undefined}
        {...holdProps}
        {...(press && !hasOwnTap
          ? {
              role: 'button',
              tabIndex: 0,
              ...(tap ? { onClick: tap } : null),
              onKeyDown: (e: React.KeyboardEvent) => {
                if (e.target !== e.currentTarget || (e.key !== 'Enter' && e.key !== ' ')) return;
                e.preventDefault();
                press();
              },
            }
          : null)}
      >
        <ElementMotionShell
          animation={layout?.animation}
          replayKey={`${block.id}-${screenReplayBase}-${layout?.animation?.entrance ?? 'none'}-${layout?.animation?.durationMs ?? 0}-${layout?.animation?.delayMs ?? 0}-${layout?.animation?.easing ?? 'ease_out'}`}
        >
          {inner}
        </ElementMotionShell>
      </div>
    </div>
  );
}

/** Stickers lie behind the content, so a touch on one lands on this, above everything. */
function TouchArea({ label, style, onTap, onHold }: { label: string; style: React.CSSProperties; onTap?: () => void; onHold?: () => void }) {
  const holdProps = useHold(onHold);
  return (
    <button
      type="button"
      className="sticker-tap"
      aria-label={label}
      style={style}
      {...holdProps}
      onClick={(e) => {
        if (onTap) onTap();
        // This click comes from the keyboard, which can't hold.
        else if (e.detail === 0) onHold?.();
      }}
    />
  );
}

const nothing = () => {};

/** An element as small as fits its frame, for the Insert panel. */
export function BlockPicture({ block, theme }: { block: Block; theme: Theme }) {
  const box = useRef<HTMLDivElement>(null);
  const [fit, setFit] = useState<number | null>(null);
  const shape = block.type === 'spacer' ? block.shape : undefined;
  useLayoutEffect(() => {
    const el = box.current;
    const frame = el?.parentElement;
    if (!el || !frame) return;
    setFit(Math.min(1, (frame.clientWidth - 24) / el.offsetWidth, (frame.clientHeight - 24) / el.offsetHeight));
  }, [block]);
  // Elements that fill the page's width are shown narrower than on a phone, so their text can be read.
  const fills = !shape && !['icon', 'badge', 'media', 'button'].includes(block.type);
  const flat = { ...block, slot: 'body', ...(block.layout ? { layout: { ...block.layout, verticalAlign: 'flow', offsetX: 0, offsetY: 0 } } : {}) } as Block;
  return (
    <div ref={box} className="block-picture" inert style={{ width: fills ? 240 : 'max-content', transform: fit ? `scale(${fit})` : undefined, visibility: fit ? undefined : 'hidden', color: theme.textPrimary }}>
      {shape ? (
        <ShapeArt shape={shape} theme={theme} />
      ) : (
        <PreviewBlock
          block={flat}
          slot="body"
          screenReplayBase=""
          colorMode={inferThemeMode(theme)}
          theme={theme}
          answers={{}}
          interactive={false}
          canDirectSelect={false}
          isSelected={false}
          onSelect={nothing}
          onFocusSelect={nothing}
          onStartDrag={nothing}
          onMoveDrag={nothing}
          onEndDrag={nothing}
          onCancelDrag={nothing}
          onKeyDown={nothing}
          t={(s) => s}
          onSetAnswer={nothing}
          onNext={nothing}
          onTriggerAction={nothing}
        />
      )}
    </div>
  );
}
