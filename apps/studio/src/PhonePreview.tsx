import React, { useEffect, useRef, useState } from 'react';
import {
  advanceSession,
  createFlowSession,
  getFlowProgress,
  getScreenById,
  goBackSession,
  inferThemeMode,
  interpolateCopy,
  isScreenValid,
  resolveFlowTheme,
  resolveScreenForMode,
  type AnswerMap,
  type BackgroundFill,
  type Block,
  type BlockSlot,
  type ColorMode,
  type EffectKind,
  type ElementAction,
  type ElementAnimation,
  type ElementAnimationEasing,
  type Flow,
  type FlowSessionState,
  type Theme,
} from '@kopees/core';
import type { DevicePreset } from './devices';
import { VectorIcon } from './VectorIcons';
import { MediaRenderer } from './VisualAssets';

export type SelectionTarget =
  | { kind: 'frame' }
  | { kind: 'header' }
  | { kind: 'cta' }
  | { kind: 'block'; blockId: string };

export function hexWithOpacity(hex: string, opacityPct: number): string {
  const clean = hex.replace('#', '');
  const full =
    clean.length === 3
      ? clean
          .split('')
          .map((c) => c + c)
          .join('')
      : clean.slice(0, 6);
  const r = parseInt(full.slice(0, 2), 16) || 0;
  const g = parseInt(full.slice(2, 4), 16) || 0;
  const b = parseInt(full.slice(4, 6), 16) || 0;
  const a = Math.max(0, Math.min(1, opacityPct / 100));
  return `rgba(${r}, ${g}, ${b}, ${a})`;
}

export function buildBackgroundFillCss(fill: BackgroundFill): string {
  if (fill.kind === 'solid') {
    return fill.color;
  }
  const stops = [...fill.stops]
    .sort((a, b) => a.position - b.position)
    .map((s) => `${hexWithOpacity(s.color, s.opacity)} ${s.position}%`)
    .join(', ');

  if (fill.kind === 'radial') {
    return `radial-gradient(circle at 50% 25%, ${stops})`;
  }
  return `linear-gradient(${fill.angle}deg, ${stops})`;
}

export function buildThemeBackground(theme: Theme): string {
  const fill = theme.backgroundFill;
  if (!fill) {
    return theme.background;
  }
  return buildBackgroundFillCss(fill);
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
  onSelectScreen?: (screenId: string) => void;
}

function getBlockHeaderZone(block: Block): 'left' | 'center' | 'right' {
  if ('align' in block && block.align) return block.align;
  if (block.layout?.horizontalAlign) return block.layout.horizontalAlign;
  return 'right';
}

export function PhonePreview({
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
  onSelectScreen,
}: PhonePreviewProps) {
  const [session, setSession] = useState<FlowSessionState>(() => createFlowSession(flow));
  const [uncontrolledColorMode, setUncontrolledColorMode] = useState<ColorMode | null>(null);
  const dragRef = useRef<{
    target: SelectionTarget;
    startClientX: number;
    startClientY: number;
    origX: number;
    origY: number;
  } | null>(null);

  useEffect(() => {
    if (interactive) {
      setSession(createFlowSession(flow));
    }
  }, [interactive, flow.id, resetSignal]);

  const activeScreenId = interactive ? session.currentScreenId : selectedScreenId;
  const rawScreen = getScreenById(flow, activeScreenId) ?? flow.screens[0];
  const activeColorMode: ColorMode =
    colorMode ?? uncontrolledColorMode ?? inferThemeMode(flow.theme);
  const theme = resolveFlowTheme(flow, activeColorMode);
  const screen = rawScreen ? resolveScreenForMode(rawScreen, activeColorMode) : undefined;

  if (!screen) return null;

  const setColorMode = (nextMode: ColorMode) => {
    if (onColorModeChange) {
      onColorModeChange(nextMode);
    } else {
      setUncontrolledColorMode(nextMode);
    }
  };

  const screenBg = screen.backgroundFill
    ? buildBackgroundFillCss(screen.backgroundFill)
    : buildThemeBackground(theme);

  const modePillPrefix =
    editModeScope === 'light' ? '☀ ' : editModeScope === 'dark' ? '☾ ' : '';

  const progress = interactive
    ? getFlowProgress(flow, session)
    : (flow.screens.findIndex((s) => s.id === screen.id) + 1) / Math.max(1, flow.screens.length);

  const canContinue = !interactive || isScreenValid(screen, session.answers);

  const setAnswer = (key: string, value: string | string[] | boolean) => {
    if (!interactive) return;
    setSession((prev) => ({
      ...prev,
      answers: { ...prev.answers, [key]: value },
    }));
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

  const headerBlocks = screen.blocks.filter((b) => b.slot === 'header');
  const bodyBlocks = screen.blocks.filter((b) => !b.slot || b.slot === 'body');
  const footerBlocks = screen.blocks.filter((b) => b.slot === 'footer');

  const headerLeftBlocks = headerBlocks.filter((b) => getBlockHeaderZone(b) === 'left');
  const headerCenterBlocks = headerBlocks.filter((b) => getBlockHeaderZone(b) === 'center');
  const headerRightBlocks = headerBlocks.filter((b) => getBlockHeaderZone(b) === 'right');

  const showBuiltInBack = screen.showBack && (!interactive || session.history.length > 1);
  const showFooterRegion = !screen.hideCta || footerBlocks.length > 0;

  const t = (str: string) =>
    interpolateCopy(str, interactive ? session.answers : {}, session.attributes);

  const bezelPad = 12;
  const outerWidth = device.width + bezelPad * 2;
  const outerHeight = device.height + bezelPad * 2;

  const canDirectSelect = !interactive && Boolean(onSelectTarget);
  const selectZone = (e: React.MouseEvent, target: SelectionTarget) => {
    if (!canDirectSelect) return;
    e.stopPropagation();
    onSelectTarget?.(target);
  };

  const startDrag = (
    e: React.PointerEvent,
    target: SelectionTarget,
    origX: number,
    origY: number,
  ) => {
    if (!canDirectSelect || !onDragOffset) return;
    e.stopPropagation();
    e.preventDefault();
    onDragStart?.();
    dragRef.current = {
      target,
      startClientX: e.clientX,
      startClientY: e.clientY,
      origX,
      origY,
    };
    (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
  };

  const moveDrag = (e: React.PointerEvent) => {
    if (!dragRef.current || !onDragOffset) return;
    const dx = Math.round((e.clientX - dragRef.current.startClientX) / scale);
    const dy = Math.round((e.clientY - dragRef.current.startClientY) / scale);
    const nextX = Math.max(-160, Math.min(160, dragRef.current.origX + dx));
    const nextY = Math.max(-160, Math.min(160, dragRef.current.origY + dy));
    onDragOffset(dragRef.current.target, nextX, nextY);
  };

  const endDrag = (e: React.PointerEvent) => {
    if (!dragRef.current) return;
    dragRef.current = null;
    (e.currentTarget as HTMLElement).releasePointerCapture(e.pointerId);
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
    <div
      className="phone-stage-box"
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
          borderRadius: device.bezelRadius,
          transform: `scale(${scale})`,
          transformOrigin: 'top left',
        }}
        role="region"
        aria-label={`${device.label} (${device.platform === 'ios' ? 'iOS' : 'Android'}) preview`}
      >
        <div
          className="phone-screen"
          style={{
            borderRadius: device.screenRadius,
            background: screenBg,
            color: theme.textPrimary,
          }}
          onClick={(e) => selectZone(e, { kind: 'frame' })}
        >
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
                {screen.backgroundMedia.media.kind === 'image_url' ? (
                  <img
                    src={screen.backgroundMedia.media.url}
                    alt=""
                    width={device.width}
                    height={device.height}
                    className="phone-bg-img"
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
                  background: `linear-gradient(180deg, rgba(0,0,0,${Math.max(0.12, (screen.backgroundMedia.overlayOpacity / 100) * 0.55)}) 0%, rgba(0,0,0,${screen.backgroundMedia.overlayOpacity / 100}) 100%)`,
                }}
              />
            </div>
          )}

          {/* OS Status Bar */}
          <div className={`os-statusbar ${device.platform}`} aria-hidden="true">
            <span className="os-time">{device.platform === 'ios' ? '9:41' : '12:00'}</span>
            {device.notchStyle === 'island' && <div className="os-island" />}
            {device.notchStyle === 'punchhole' && <div className="os-punchhole" />}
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
                Host app receives <code translate="no">onComplete(answers)</code> and launches your
                paywall.
              </p>
              <pre className="answers-dump" translate="no">
                {JSON.stringify(session.answers, null, 2)}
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
                      aria-label="Previous Screen"
                      style={{ color: theme.textSecondary }}
                      onClick={(e) => {
                        if (canDirectSelect) {
                          selectZone(e, { kind: 'header' });
                          return;
                        }
                        handleBack();
                      }}
                    >
                      {device.platform === 'ios' ? '‹ Back' : '←'}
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
                      answers={session.answers}
                      interactive={interactive}
                      canDirectSelect={canDirectSelect}
                      isSelected={
                        canDirectSelect &&
                        selection.kind === 'block' &&
                        selection.blockId === block.id
                      }
                      modePillPrefix={modePillPrefix}
                      onSelect={(e) => selectZone(e, { kind: 'block', blockId: block.id })}
                      onStartDrag={(e) =>
                        startDrag(
                          e,
                          { kind: 'block', blockId: block.id },
                          block.layout?.offsetX ?? 0,
                          block.layout?.offsetY ?? 0,
                        )
                      }
                      onMoveDrag={moveDrag}
                      onEndDrag={endDrag}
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
                        answers={session.answers}
                        interactive={interactive}
                        canDirectSelect={canDirectSelect}
                        isSelected={
                          canDirectSelect &&
                          selection.kind === 'block' &&
                          selection.blockId === block.id
                        }
                        modePillPrefix={modePillPrefix}
                        onSelect={(e) => selectZone(e, { kind: 'block', blockId: block.id })}
                        onStartDrag={(e) =>
                          startDrag(
                            e,
                            { kind: 'block', blockId: block.id },
                            block.layout?.offsetX ?? 0,
                            block.layout?.offsetY ?? 0,
                          )
                        }
                        onMoveDrag={moveDrag}
                        onEndDrag={endDrag}
                        t={t}
                        onSetAnswer={setAnswer}
                        onNext={handleNext}
                        onTriggerAction={handleElementAction}
                      />
                    ))
                  ) : screen.showProgress ? (
                    <div
                      className="phone-progress-track"
                      style={{ backgroundColor: theme.surface }}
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
                          backgroundColor: theme.primary,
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
                      answers={session.answers}
                      interactive={interactive}
                      canDirectSelect={canDirectSelect}
                      isSelected={
                        canDirectSelect &&
                        selection.kind === 'block' &&
                        selection.blockId === block.id
                      }
                      modePillPrefix={modePillPrefix}
                      onSelect={(e) => selectZone(e, { kind: 'block', blockId: block.id })}
                      onStartDrag={(e) =>
                        startDrag(
                          e,
                          { kind: 'block', blockId: block.id },
                          block.layout?.offsetX ?? 0,
                          block.layout?.offsetY ?? 0,
                        )
                      }
                      onMoveDrag={moveDrag}
                      onEndDrag={endDrag}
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
                      style={{ color: theme.textSecondary }}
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
                key={`${screen.id}-${screen.animation?.transition ?? 'none'}-${animationReplayKey}`}
                data-slot="body"
                className={`phone-body ${animClass}`}
                style={{
                  justifyContent,
                  gap: `${screen.contentGap ?? 12}px`,
                  animationDuration: animDuration,
                  animationTimingFunction: animEasing,
                }}
              >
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
                      answers={session.answers}
                      interactive={interactive}
                      canDirectSelect={canDirectSelect}
                      isSelected={isBlockSelected}
                      modePillPrefix={modePillPrefix}
                      onSelect={(e) => selectZone(e, { kind: 'block', blockId: block.id })}
                      onStartDrag={(e) =>
                        startDrag(
                          e,
                          { kind: 'block', blockId: block.id },
                          block.layout?.offsetX ?? 0,
                          block.layout?.offsetY ?? 0,
                        )
                      }
                      onMoveDrag={moveDrag}
                      onEndDrag={endDrag}
                      t={t}
                      onSetAnswer={setAnswer}
                      onNext={handleNext}
                      onTriggerAction={handleElementAction}
                    />
                  );
                })}
              </div>

              {/* Selectable & Draggable Footer Dock (Custom Footer Blocks + Built-In CTA) */}
              {showFooterRegion && (
                <div data-slot="footer" className="phone-footer">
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
                        answers={session.answers}
                        interactive={interactive}
                        canDirectSelect={canDirectSelect}
                        isSelected={isBlockSelected}
                        modePillPrefix={modePillPrefix}
                        onSelect={(e) => selectZone(e, { kind: 'block', blockId: block.id })}
                        onStartDrag={(e) =>
                          startDrag(
                            e,
                            { kind: 'block', blockId: block.id },
                            block.layout?.offsetX ?? 0,
                            block.layout?.offsetY ?? 0,
                          )
                        }
                        onMoveDrag={moveDrag}
                        onEndDrag={endDrag}
                        t={t}
                        onSetAnswer={setAnswer}
                        onNext={handleNext}
                        onTriggerAction={handleElementAction}
                      />
                    );
                  })}

                  {!screen.hideCta && (
                    <div className="phone-footer-cta-row" style={{ justifyContent: ctaJustify }}>
                      <div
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
                          transform: `translate(${ctaStyle?.offsetX ?? 0}px, ${ctaStyle?.offsetY ?? 0}px)`,
                        }}
                        onClick={(e) => selectZone(e, { kind: 'cta' })}
                      >
                        {canDirectSelect && selection.kind === 'cta' && (
                          <div className="zone-pill-bar">
                            <span
                              className="zone-drag-handle"
                              title="Drag to move CTA"
                              onPointerDown={(e) =>
                                startDrag(e, { kind: 'cta' }, ctaStyle?.offsetX ?? 0, ctaStyle?.offsetY ?? 0)
                              }
                              onPointerMove={moveDrag}
                              onPointerUp={endDrag}
                            >
                              ⋮⋮ {modePillPrefix}CTA ({ctaStyle?.offsetX ?? 0}, {ctaStyle?.offsetY ?? 0})
                            </span>
                          </div>
                        )}
                        <ElementMotionShell
                          animation={ctaStyle?.animation}
                          replayKey={`cta-${screenReplayBase}-${ctaStyle?.animation?.entrance ?? 'none'}-${ctaStyle?.animation?.durationMs ?? 0}-${ctaStyle?.animation?.delayMs ?? 0}-${ctaStyle?.animation?.easing ?? 'ease_out'}`}
                        >
                          <button
                            type="button"
                            disabled={interactive && !canContinue}
                            onClick={(e) => {
                              if (canDirectSelect) {
                                selectZone(e, { kind: 'cta' });
                                return;
                              }
                              handleNext();
                            }}
                            className="phone-cta"
                            style={{
                              backgroundColor: ctaStyle?.backgroundColor ?? theme.primary,
                              color: ctaStyle?.textColor ?? theme.primaryText,
                              borderRadius: ctaStyle?.cornerRadius ?? theme.radius,
                              height: `${ctaStyle?.heightPx ?? 52}px`,
                              paddingInline: ctaStyle?.widthMode === 'hug' ? 28 : 16,
                              opacity:
                                ((ctaStyle?.opacity ?? 100) / 100) *
                                (interactive && !canContinue ? 0.45 : 1),
                              ...buildEffectStyle(ctaStyle?.effect),
                            }}
                          >
                            {t(screen.ctaLabel)}
                          </button>
                        </ElementMotionShell>
                      </div>
                    </div>
                  )}
                </div>
              )}
            </>
          )}

          <div className="os-bottom-bar" aria-hidden="true">
            <div className={`os-home-pill ${device.platform}`} />
          </div>
        </div>
      </div>
    </div>
  );
}

function PreviewBlock({
  block,
  slot,
  screenReplayBase,
  colorMode,
  theme,
  answers,
  interactive,
  canDirectSelect,
  isSelected,
  modePillPrefix,
  onSelect,
  onStartDrag,
  onMoveDrag,
  onEndDrag,
  t,
  onSetAnswer,
  onNext,
  onTriggerAction,
}: {
  block: Block;
  slot: BlockSlot;
  screenReplayBase: string;
  colorMode: ColorMode;
  theme: Theme;
  answers: AnswerMap;
  interactive: boolean;
  canDirectSelect: boolean;
  isSelected: boolean;
  modePillPrefix: string;
  onSelect: (e: React.MouseEvent) => void;
  onStartDrag: (e: React.PointerEvent) => void;
  onMoveDrag: (e: React.PointerEvent) => void;
  onEndDrag: (e: React.PointerEvent) => void;
  t: (s: string) => string;
  onSetAnswer: (key: string, val: string | string[] | boolean) => void;
  onNext: (override?: AnswerMap) => void;
  onTriggerAction: (action: ElementAction, opts?: { url?: string }) => void;
}) {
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
  const inHeader = slot === 'header';

  const horizontalPinPos: React.CSSProperties = isPinned
    ? layout?.widthMode === 'fixed' || layout?.widthMode === 'hug'
      ? layout.horizontalAlign === 'left'
        ? { left: 22 }
        : layout.horizontalAlign === 'right'
          ? { right: 22 }
          : { left: '50%' }
      : { left: 22, right: 22 }
    : {};

  const isHorizCenteredPin =
    isPinned &&
    (layout?.widthMode === 'fixed' || layout?.widthMode === 'hug') &&
    layout?.horizontalAlign === 'center';

  const pinTransformParts: string[] = [];
  if (isHorizCenteredPin) pinTransformParts.push('translateX(-50%)');
  if (isPinned && vAlign === 'center') pinTransformParts.push('translateY(-50%)');
  if (ox !== 0 || oy !== 0) pinTransformParts.push(`translate(${ox}px, ${oy}px)`);

  const blockStyle: React.CSSProperties = {
    opacity: layout ? layout.opacity / 100 : 1,
    paddingInline: layout?.paddingX ?? 0,
    paddingBlock: layout?.paddingY ?? 0,
    ...(inHeader
      ? {
          width:
            layout?.widthMode === 'fixed' && layout.widthPx
              ? `${layout.widthPx}px`
              : 'fit-content',
          flexShrink: 0,
        }
      : isPinned
        ? {
            position: 'absolute',
            zIndex: isSelected ? 20 : 8,
            ...(vAlign === 'top' ? { top: 26 } : vAlign === 'bottom' ? { bottom: 18 } : { top: '50%' }),
            ...horizontalPinPos,
            width:
              layout?.widthMode === 'fixed' && layout.widthPx
                ? `${layout.widthPx}px`
                : layout?.widthMode === 'hug'
                  ? 'fit-content'
                  : 'auto',
          }
        : {
            width:
              layout?.widthMode === 'fixed' && layout.widthPx
                ? `${layout.widthPx}px`
                : layout?.widthMode === 'hug'
                  ? 'fit-content'
                  : '100%',
            alignSelf:
              layout?.horizontalAlign === 'left'
                ? 'flex-start'
                : layout?.horizontalAlign === 'right'
                  ? 'flex-end'
                  : 'center',
          }),
    transform: pinTransformParts.length > 0 ? pinTransformParts.join(' ') : undefined,
    ...buildEffectStyle(layout?.effect),
  };

  const cardFx = buildEffectStyle(theme.cardEffect);
  const cardSurface = layout?.backgroundColor ?? theme.surface;
  const cardBorder = layout?.borderColor ?? theme.border;
  const elText = layout?.textColor ?? theme.textPrimary;
  const elAccent = layout?.accentColor ?? theme.accent;

  const inner = (() => {
    switch (block.type) {
      case 'heading':
        return (
          <h2
            className="blk-atomic-heading"
            style={{
              fontSize: `${block.fontSize}px`,
              fontWeight: Number(block.fontWeight),
              textAlign: block.align,
              color: block.textColor ?? elText,
              lineHeight: block.lineHeight,
            }}
          >
            {t(block.text)}
          </h2>
        );

      case 'subtext':
        return (
          <p
            className="blk-atomic-subtext"
            style={{
              fontSize: `${block.fontSize}px`,
              fontWeight: Number(block.fontWeight),
              textAlign: block.align,
              color: block.textColor ?? layout?.textColor ?? theme.textSecondary,
              lineHeight: block.lineHeight,
            }}
          >
            {t(block.text)}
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
              }}
            >
              {t(block.text)}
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
            <MediaRenderer media={block.media} theme={theme} />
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
            <VectorIcon name={block.icon} size={block.size} colorMode={colorMode} />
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
        const answerKey = block.answerKey?.trim() || `switch_${block.id}`;
        const isChecked =
          block.action === 'toggle_theme'
            ? colorMode === 'dark'
            : block.action === 'set_answer'
              ? typeof answers[answerKey] === 'boolean'
                ? Boolean(answers[answerKey])
                : block.defaultChecked
              : typeof answers[`perm_${block.permissionType ?? 'push'}`] === 'boolean'
                ? Boolean(answers[`perm_${block.permissionType ?? 'push'}`])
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
          } else if (block.action === 'set_answer') {
            onSetAnswer(answerKey, !isChecked);
          } else {
            onSetAnswer(`perm_${block.permissionType ?? 'push'}`, !isChecked);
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
            {block.icon && (
              <VectorIcon name={block.icon} size={iconSize} colorMode={colorMode} />
            )}
            <span>{t(block.label)}</span>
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
            <h2 className="blk-title" style={{ color: elText }}>
              {t(block.title)}
            </h2>
            {block.subtitle && (
              <p className="blk-subtitle" style={{ color: theme.textSecondary }}>
                {t(block.subtitle)}
              </p>
            )}
          </div>
        );

      case 'quiz_single': {
        const selected = answers[block.answerKey];
        return (
          <div className="blk-stack">
            {block.question ? (
              <h2 className="blk-title" style={{ color: elText }}>
                {t(block.question)}
              </h2>
            ) : null}
            {block.subtitle ? (
              <p className="blk-subtitle" style={{ color: theme.textSecondary }}>
                {t(block.subtitle)}
              </p>
            ) : null}
            <div className="blk-options" role="radiogroup" aria-label={block.question || 'Quiz options'}>
              {block.options.map((opt) => {
                const active = selected === opt.id;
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
                      onSetAnswer(block.answerKey, opt.id);
                      if (interactive && block.autoAdvance) {
                        onNext({ ...answers, [block.answerKey]: opt.id });
                      }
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
                    {opt.emoji && (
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
        return (
          <div className="blk-stack">
            {block.question ? (
              <h2 className="blk-title" style={{ color: elText }}>
                {t(block.question)}
              </h2>
            ) : null}
            {block.subtitle ? (
              <p className="blk-subtitle" style={{ color: theme.textSecondary }}>
                {t(block.subtitle)}
              </p>
            ) : null}
            <div className="blk-options" role="group" aria-label={block.question || 'Multi select options'}>
              {block.options.map((opt) => {
                const active = selected.includes(opt.id);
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
                    {opt.emoji && (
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
              <label className="blk-title" htmlFor={`preview-input-${block.id}`} style={{ color: elText }}>
                {t(block.label)}
              </label>
            ) : null}
            {block.subtitle ? (
              <p className="blk-subtitle" style={{ color: theme.textSecondary }}>
                {t(block.subtitle)}
              </p>
            ) : null}
            <input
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
            />
          </div>
        );

      case 'social_proof':
        return (
          <div className="blk-stack">
            <div className="blk-rating" style={{ color: elAccent }}>
              {'★'.repeat(Math.round(block.rating))} {block.rating.toFixed(1)} ·{' '}
              {block.ratingCountLabel}
            </div>
            {block.headline ? (
              <h2 className="blk-title" style={{ color: elText }}>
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
        return (
          <div className="blk-stack" style={{ textAlign: 'center', alignItems: 'center' }}>
            {block.media && <MediaRenderer media={block.media} theme={theme} />}
            {block.title ? (
              <h2 className="blk-title" style={{ color: elText }}>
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
              <h2 className="blk-title" style={{ color: elText }}>
                {t(block.title)}
              </h2>
            ) : null}
            {block.description ? (
              <p className="blk-subtitle" style={{ color: theme.textSecondary }}>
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
              style={{ color: theme.textSecondary, marginTop: 2 }}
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
              <h2 className="blk-title" style={{ color: elText }}>
                {t(block.headline)}
              </h2>
            ) : null}
            {block.subtitle ? (
              <p className="blk-subtitle" style={{ color: theme.textSecondary }}>
                {t(block.subtitle)}
              </p>
            ) : null}
            <div className="blk-options">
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
                  <span style={{ color: elAccent, fontSize: 18 }} aria-hidden="true">
                    {item.icon}
                  </span>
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
            </div>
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
              <h2 className="blk-title" style={{ color: elText }}>
                {t(block.title)}
              </h2>
            ) : null}
            {block.description ? (
              <p className="blk-subtitle" style={{ color: theme.textSecondary }}>
                {t(block.description)}
              </p>
            ) : null}
          </div>
        );

      case 'comparison':
        return (
          <div className="blk-stack">
            {block.headline ? (
              <h2 className="blk-title" style={{ color: elText }}>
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
              <h2 className="blk-title" style={{ color: elText }}>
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
            <p style={{ color: theme.textSecondary }}>Rendered by your host React Native app.</p>
          </div>
        );
    }
  })();

  return (
    <div
      className={`block-zone ${canDirectSelect ? 'selectable-zone' : ''} ${
        isSelected ? 'zone-selected' : ''
      }`}
      style={blockStyle}
      onClick={onSelect}
    >
      {isSelected && (
        <div className={`zone-pill-bar ${inHeader ? 'zone-pill-below' : ''}`}>
          <span
            className="zone-drag-handle"
            title="Drag to move this element"
            onPointerDown={onStartDrag}
            onPointerMove={onMoveDrag}
            onPointerUp={onEndDrag}
            translate="no"
          >
            ⋮⋮ {modePillPrefix}
            {block.type}
            {ox !== 0 || oy !== 0 ? ` (${ox}, ${oy})` : ''}
          </span>
        </div>
      )}
      <ElementMotionShell
        animation={layout?.animation}
        replayKey={`${block.id}-${screenReplayBase}-${layout?.animation?.entrance ?? 'none'}-${layout?.animation?.durationMs ?? 0}-${layout?.animation?.delayMs ?? 0}-${layout?.animation?.easing ?? 'ease_out'}`}
      >
        {inner}
      </ElementMotionShell>
    </div>
  );
}
