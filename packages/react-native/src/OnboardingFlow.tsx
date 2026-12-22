import React, { createContext, memo, useContext, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import {
  AccessibilityInfo,
  Animated,
  Easing,
  Image,
  KeyboardAvoidingView,
  Linking,
  Platform,
  Pressable,
  SafeAreaView,
  ScrollView,
  StyleSheet,
  Switch,
  Text,
  TextInput,
  View,
  useColorScheme,
  type ImageSourcePropType,
} from 'react-native';
import {
  ICON_3D_COLORS,
  advanceSession,
  backgroundFillCss,
  createFlowSession,
  getBackgroundFillFallbackHex,
  getFlowProgress,
  getScreenById,
  goBackSession,
  inferThemeMode,
  interpolateCopy,
  optionLabelsOf,
  isScreenValid,
  resolveFlowTheme,
  resolveScreenForMode,
  type AnswerMap,
  type Block,
  type ColorMode,
  type ElementAction,
  type ElementAnimation,
  type Flow,
  type FlowSessionState,
  type Theme,
  type VectorIconName,
  type VisualMedia,
  type OptionLabels,
} from '@kopees/core';
import { DEFAULT_API_URL, KopeesClient, type LoadFlowResult, type StorageAdapter } from './client.js';
import { sameAnswersFor } from './blockAnswers.js';
import { Illustration, gradientStyle } from './Illustration.js';
import { askPermission, attempt } from './hostCallbacks.js';
import { BACKGROUND_IMAGE_WIDTH, buildImageUri, upcomingImages } from './images.js';
import { EASING_CURVES, screenStart } from './motion.js';

export type PermissionResult = 'granted' | 'denied';

export interface CustomScreenProps {
  answers: AnswerMap;
  props?: Record<string, unknown>;
  onNext: () => void;
  onSetAnswer: (key: string, value: string | string[] | number | boolean) => void;
}

export interface LottieRenderProps {
  source: { uri: string } | unknown;
  loop: boolean;
  speed: number;
  height: number;
}

/** How long a screen took to be ready, measured on the JS thread. */
export interface ScreenTiming {
  screenId: string;
  /** True for the first screen: counted from when onboarding opened. Others count from the tap. */
  first: boolean;
  readyMs: number;
  /** Where the flow came from. */
  source: LoadFlowResult['source'];
}

export interface OnboardingFlowProps {
  /** Defaults to https://api.kopees.com */
  apiUrl?: string;
  /** Publishable key (`kp_pub_…`) from Studio → Connect app. Omit for single-workspace self-hosting. */
  publishableKey?: string;
  /** Your app's version, shown in Studio's live SDK status. */
  appVersion?: string;
  /** Log requests and decisions to the console with a [Kopees] prefix. */
  debug?: boolean;
  placement: string;
  userId: string;
  fallback: Flow;
  colorScheme?: 'light' | 'dark' | 'system';
  timeoutMs?: number;
  storage?: StorageAdapter;
  nextImageBaseUrl?: string;
  assetResolver?: Record<string, ImageSourcePropType | unknown>;
  renderLottie?: (props: LottieRenderProps) => React.ReactNode;
  userAttributes?: Record<string, string | number | boolean>;
  customScreens?: Record<string, React.ComponentType<CustomScreenProps>>;
  onRequestPermission?: (type: 'push' | 'att' | 'location') => Promise<PermissionResult>;
  onColorModeChange?: (mode: ColorMode) => void;
  onHaptic?: (kind: 'selection' | 'impact') => void;
  /** Shown while the flow loads, for `timeoutMs` at most. Nothing is shown by default. */
  renderLoading?: () => React.ReactNode;
  onComplete: (result: {
    answers: AnswerMap;
    flowId: string;
    variantId: string;
  }) => void;
  onDismiss?: () => void;
  /** Called once for each screen shown, for your own performance monitoring. */
  onScreenTiming?: (timing: ScreenTiming) => void;
}

// Defaults that keep their identity, so blocks aren't drawn again for nothing.
const NO_ASSETS: Record<string, ImageSourcePropType | unknown> = {};
const NO_ATTRIBUTES: Record<string, string | number | boolean> = {};
const NO_SCREENS: Record<string, React.ComponentType<CustomScreenProps>> = {};

const ReduceMotionContext = createContext(false);

/** The phone's "reduce motion" setting. */
function useReduceMotion(): boolean {
  const [reduce, setReduce] = useState(false);
  useEffect(() => {
    let active = true;
    attempt(() => AccessibilityInfo.isReduceMotionEnabled().then((on) => active && setReduce(on)));
    const subscription = AccessibilityInfo.addEventListener('reduceMotionChanged', setReduce);
    return () => {
      active = false;
      subscription.remove();
    };
  }, []);
  return reduce;
}

/** One movement, on the native thread, so a busy JS thread doesn't make it stutter. */
function motionTo(value: Animated.Value, toValue: number, easing: ElementAnimation['easing'], duration: number): Animated.CompositeAnimation {
  if (easing === 'spring') return Animated.spring(value, { toValue, useNativeDriver: true, damping: 18, stiffness: 180 });
  const [x1, y1, x2, y2] = EASING_CURVES[easing];
  return Animated.timing(value, { toValue, duration, easing: Easing.bezier(x1, y1, x2, y2), useNativeDriver: true });
}

export function OnboardingFlow({
  apiUrl = DEFAULT_API_URL,
  publishableKey,
  appVersion,
  debug,
  placement,
  userId,
  fallback,
  colorScheme = 'system',
  timeoutMs,
  storage,
  nextImageBaseUrl,
  assetResolver = NO_ASSETS,
  renderLottie,
  userAttributes = NO_ATTRIBUTES,
  customScreens = NO_SCREENS,
  onRequestPermission,
  onColorModeChange,
  onHaptic,
  renderLoading,
  onComplete,
  onDismiss,
  onScreenTiming,
}: OnboardingFlowProps) {
  const client = useMemo(
    () =>
      new KopeesClient({
        baseUrl: apiUrl,
        userId,
        timeoutMs,
        storage,
        publishableKey,
        appVersion,
        debug,
        platform: `${Platform.OS} ${String(Platform.Version)}`,
      }),
    [apiUrl, userId, timeoutMs, storage, publishableKey, appVersion, debug],
  );

  const systemScheme = useColorScheme();
  const [userColorMode, setUserColorMode] = useState<ColorMode | null>(null);
  const [flow, setFlow] = useState<Flow | null>(null);
  const [session, setSession] = useState<FlowSessionState | null>(null);
  // The newest session, also between a tap and the redraw that follows it.
  const latestSession = useRef<FlowSessionState | null>(null);
  const updateSession = (next: FlowSessionState) => {
    latestSession.current = next;
    setSession(next);
  };
  const reduceMotion = useReduceMotion();
  const fadeAnim = useRef(new Animated.Value(1)).current;
  const translateX = useRef(new Animated.Value(0)).current;
  const translateY = useRef(new Animated.Value(0)).current;
  const scaleAnim = useRef(new Animated.Value(1)).current;
  const askingPermission = useRef(false);
  /** When the wait for the next screen began, until that screen is ready. */
  const waitingSince = useRef<{ at: number; first: boolean } | null>(null);
  const flowSource = useRef<LoadFlowResult['source']>('fallback');

  useEffect(() => {
    let active = true;
    waitingSince.current = { at: Date.now(), first: true };
    void client.loadFlow(placement, fallback).then(({ flow: loaded, source }) => {
      if (!active) return;
      flowSource.current = source;
      setFlow(loaded);
      updateSession(createFlowSession(loaded, userAttributes));
      client.track({
        event: 'flow_started',
        flowId: loaded.id,
        variantId: loaded.variantId,
        placement: loaded.placement,
      });
    });
    return () => {
      active = false;
      void client.flush();
    };
  }, [client, placement, fallback]);

  const labels = useMemo(() => (flow ? optionLabelsOf(flow) : {}), [flow]);

  const currentScreen = useMemo(
    () => (flow && session ? getScreenById(flow, session.currentScreenId) : undefined),
    [flow, session],
  );

  const activeColorMode: ColorMode =
    userColorMode ??
    (colorScheme === 'light' || colorScheme === 'dark'
      ? colorScheme
      : systemScheme === 'light' || systemScheme === 'dark'
        ? systemScheme
        : flow
          ? inferThemeMode(flow.theme)
          : 'dark');

  const currentScreenId = currentScreen?.id;
  useEffect(() => {
    if (!flow || !currentScreenId) return;
    for (const uri of upcomingImages(flow, currentScreenId, activeColorMode, nextImageBaseUrl)) {
      attempt(() => Image.prefetch(uri));
    }
  }, [flow, currentScreenId, activeColorMode, nextImageBaseUrl]);

  useEffect(() => {
    if (!flow || !currentScreen) return;
    const since = waitingSince.current;
    waitingSince.current = null;
    const timing = since && { first: since.first, readyMs: Math.max(0, Date.now() - since.at), source: flowSource.current };
    client.track({
      event: 'screen_viewed',
      flowId: flow.id,
      variantId: flow.variantId,
      placement: flow.placement,
      screenId: currentScreen.id,
      ...(timing ? { properties: timing } : {}),
    });
    if (!timing) return;
    if (debug) console.log(`[Kopees] Screen "${currentScreen.id}" was ready in ${timing.readyMs} ms${timing.first ? ` (flow from ${timing.source})` : ''}.`);
    attempt(() => onScreenTiming?.({ screenId: currentScreen.id, ...timing }));
  }, [flow, currentScreen?.id]);

  // Before the first paint of the new screen: otherwise it shows for a frame, then disappears.
  useLayoutEffect(() => {
    if (!currentScreen) return;
    const { transition, durationMs, easing } = currentScreen.animation ?? { transition: 'slide_left', durationMs: 260, easing: 'ease_out' };
    const start = screenStart(transition, reduceMotion);
    fadeAnim.setValue(start ? start.opacity : 1);
    translateX.setValue(start?.translateX ?? 0);
    translateY.setValue(start?.translateY ?? 0);
    scaleAnim.setValue(start?.scale ?? 1);
    if (!start) return;
    const running = Animated.parallel([
      motionTo(fadeAnim, 1, easing === 'spring' ? 'ease_out' : easing, durationMs),
      motionTo(translateX, 0, easing, durationMs),
      motionTo(translateY, 0, easing, durationMs),
      motionTo(scaleAnim, 1, easing, durationMs),
    ]);
    running.start();
    return () => running.stop();
  }, [flow, currentScreen?.id]);

  const theme = useMemo(() => flow && resolveFlowTheme(flow, activeColorMode), [flow, activeColorMode]);
  const resolvedScreen = useMemo(() => currentScreen && resolveScreenForMode(currentScreen, activeColorMode), [currentScreen, activeColorMode]);
  // Blocks get callbacks that never change and always run the newest code.
  const latestHandlers = useRef<BlockHandlers | null>(null);
  const handlers = useMemo<BlockHandlers>(
    () => ({
      onSetAnswer: (key, value) => latestHandlers.current?.onSetAnswer(key, value),
      onNext: (answers) => latestHandlers.current?.onNext(answers),
      onBack: () => latestHandlers.current?.onBack(),
      onCompleteNow: () => latestHandlers.current?.onCompleteNow(),
      onRequestPermission: async (type) => latestHandlers.current?.onRequestPermission(type),
      onAction: (action, opts) => latestHandlers.current?.onAction(action, opts),
    }),
    [],
  );

  if (!flow || !session || !currentScreen || !theme || !resolvedScreen) {
    return renderLoading ? <>{renderLoading()}</> : null;
  }

  const haptic = (kind: 'selection' | 'impact') => attempt(() => onHaptic?.(kind));
  const headerBlocks = resolvedScreen.blocks.filter((b) => b.slot === 'header');
  const bodyBlocks = resolvedScreen.blocks.filter((b) => !b.slot || b.slot === 'body');
  const footerBlocks = resolvedScreen.blocks.filter((b) => b.slot === 'footer');

  const getBlockHorizontalAlign = (block: Block): 'left' | 'center' | 'right' => {
    if ('align' in block && block.align) return block.align;
    return block.layout?.horizontalAlign ?? 'center';
  };
  const headerLeftBlocks = headerBlocks.filter((b) => getBlockHorizontalAlign(b) === 'left');
  const headerCenterBlocks = headerBlocks.filter((b) => getBlockHorizontalAlign(b) === 'center');
  const headerRightBlocks = headerBlocks.filter((b) => getBlockHorizontalAlign(b) === 'right');

  const handleSetColorMode = (nextMode: ColorMode) => {
    haptic('selection');
    setUserColorMode(nextMode);
    onColorModeChange?.(nextMode);
  };

  const handleElementAction = (
    action: ElementAction,
    opts?: { permissionType?: 'push' | 'att' | 'location'; url?: string },
  ) => {
    switch (action) {
      case 'none':
        return;
      case 'back':
        handleBack();
        return;
      case 'complete':
        handleFinish((latestSession.current ?? session).answers);
        return;
      case 'permission':
        void handlePermission(opts?.permissionType ?? 'push');
        return;
      case 'toggle_theme':
        handleSetColorMode(activeColorMode === 'dark' ? 'light' : 'dark');
        return;
      case 'set_light_mode':
        handleSetColorMode('light');
        return;
      case 'set_dark_mode':
        handleSetColorMode('dark');
        return;
      case 'open_url':
        if (opts?.url) attempt(() => Linking.openURL(opts.url!));
        return;
      case 'skip':
      case 'next':
      default:
        handleNext();
    }
  };
  const progress = getFlowProgress(flow, session);
  const canContinue = isScreenValid(resolvedScreen, session.answers);
  const ctaStyle = resolvedScreen.ctaStyle;
  const fill = resolvedScreen.backgroundFill ?? theme.backgroundFill;
  const gradient = fill && fill.kind !== 'solid' ? fill : null;
  // What shows under see-through stops, and instead of the gradient in an older React Native.
  const rootBgColor = gradient?.stops.some((s) => s.opacity < 100) ? theme.background : getBackgroundFillFallbackHex(fill, theme.background);
  const rootGradient = gradient && gradientStyle(backgroundFillCss(gradient));

  const justifyContent =
    resolvedScreen.contentAlign === 'top'
      ? 'flex-start'
      : resolvedScreen.contentAlign === 'bottom'
        ? 'flex-end'
        : 'center';

  const ctaAlignSelf =
    ctaStyle?.horizontalAlign === 'left'
      ? 'flex-start'
      : ctaStyle?.horizontalAlign === 'right'
        ? 'flex-end'
        : 'center';

  const handleSetAnswer = (key: string, value: string | string[] | number | boolean) => {
    haptic('selection');
    const latest = latestSession.current ?? session;
    updateSession({ ...latest, answers: { ...latest.answers, [key]: value } });
    client.track({
      event: 'answer_selected',
      flowId: flow.id,
      variantId: flow.variantId,
      placement: flow.placement,
      screenId: currentScreen.id,
      properties: { key, value },
    });
  };

  const handleFinish = (answers: AnswerMap) => {
    client.track({
      event: 'flow_completed',
      flowId: flow.id,
      variantId: flow.variantId,
      placement: flow.placement,
    });
    onComplete({
      answers,
      flowId: flow.id,
      variantId: flow.variantId,
    });
  };

  const handleNext = (newAnswers?: AnswerMap) => {
    const latest = latestSession.current ?? session;
    // A second tap before the next screen is drawn must not skip that screen, or finish twice.
    if (latest.currentScreenId !== session.currentScreenId || latest.completed !== session.completed) return;
    waitingSince.current = { at: Date.now(), first: false };
    haptic('impact');
    const nextState = advanceSession(flow, newAnswers ? { ...latest, answers: { ...latest.answers, ...newAnswers } } : latest);
    updateSession(nextState);

    if (nextState.completed) {
      handleFinish(nextState.answers);
    }
  };

  const handleBack = () => {
    const latest = latestSession.current ?? session;
    if (latest.currentScreenId !== session.currentScreenId) return;
    waitingSince.current = { at: Date.now(), first: false };
    haptic('selection');
    updateSession(goBackSession(latest));
  };

  const handlePermission = async (type: 'push' | 'att' | 'location') => {
    // A second tap while the system dialog is up must not skip a screen.
    if (askingPermission.current) return;
    askingPermission.current = true;
    const res = await askPermission(onRequestPermission, type);
    askingPermission.current = false;
    client.track({
      event: 'permission_responded',
      flowId: flow.id,
      variantId: flow.variantId,
      placement: flow.placement,
      screenId: currentScreen.id,
      properties: { type, result: res },
    });
    handleNext();
  };

  latestHandlers.current = {
    onSetAnswer: handleSetAnswer,
    onNext: handleNext,
    onBack: handleBack,
    onCompleteNow: () => handleFinish((latestSession.current ?? session).answers),
    onRequestPermission: handlePermission,
    onAction: handleElementAction,
  };
  const blockProps = {
    theme,
    colorMode: activeColorMode,
    answers: session.answers,
    attributes: session.attributes,
    labels,
    nextImageBaseUrl,
    assetResolver,
    renderLottie,
    customScreens,
    ...handlers,
  };

  return (
    <ReduceMotionContext.Provider value={reduceMotion}>
    <SafeAreaView style={[styles.root, { backgroundColor: rootBgColor }, rootGradient]}>
      {/* Optional Full-Screen Background Media Layer */}
      {resolvedScreen.backgroundMedia && (
        <View style={StyleSheet.absoluteFill} pointerEvents="none">
          {resolvedScreen.backgroundMedia.media.kind === 'image_url' && (
            <Image
              source={{
                uri: buildImageUri(
                  resolvedScreen.backgroundMedia.media.url,
                  resolvedScreen.backgroundMedia.media.cacheWithNextImage,
                  nextImageBaseUrl,
                  BACKGROUND_IMAGE_WIDTH,
                ),
              }}
              blurRadius={resolvedScreen.backgroundMedia.blurPx}
              resizeMode="cover"
              style={StyleSheet.absoluteFill}
            />
          )}
          {resolvedScreen.backgroundMedia.media.kind === 'device_asset' &&
            assetResolver[resolvedScreen.backgroundMedia.media.assetKey] ? (
              <Image
                source={
                  assetResolver[
                    resolvedScreen.backgroundMedia.media.assetKey
                  ] as ImageSourcePropType
                }
                blurRadius={resolvedScreen.backgroundMedia.blurPx}
                resizeMode="cover"
                style={StyleSheet.absoluteFill}
              />
            ) : null}
          <View
            style={[
              StyleSheet.absoluteFill,
              {
                backgroundColor: `rgba(0, 0, 0, ${resolvedScreen.backgroundMedia.overlayOpacity / 100})`,
              },
            ]}
          />
        </View>
      )}
      <View style={styles.topBar}>
        <View style={styles.topZone}>
          {resolvedScreen.showBack && session.history.length > 1 ? (
            <Pressable accessibilityRole="button" hitSlop={HIT_SLOP} onPress={handleBack} style={styles.topBtn}>
              <Text style={[styles.topBtnText, { color: theme.textSecondary }]}>Back</Text>
            </Pressable>
          ) : headerLeftBlocks.length === 0 ? (
            <View style={styles.topBtn} />
          ) : null}
          {headerLeftBlocks.map((block) => (
            <MemoBlock key={block.id} block={block} inSlot="header" {...blockProps} />
          ))}
        </View>

        <View style={styles.topCenterZone}>
          {resolvedScreen.showProgress ? (
            <View
              accessible
              accessibilityRole="progressbar"
              accessibilityLabel="Progress"
              accessibilityValue={{ min: 0, max: 100, now: Math.round(progress * 100) }}
              style={[styles.progressTrack, { backgroundColor: theme.surface }]}
            >
              <View
                style={[
                  styles.progressFill,
                  { width: `${Math.round(progress * 100)}%`, backgroundColor: theme.primary },
                ]}
              />
            </View>
          ) : null}
          {headerCenterBlocks.map((block) => (
            <MemoBlock key={block.id} block={block} inSlot="header" {...blockProps} />
          ))}
        </View>

        <View style={[styles.topZone, { justifyContent: 'flex-end' }]}>
          {headerRightBlocks.map((block) => (
            <MemoBlock key={block.id} block={block} inSlot="header" {...blockProps} />
          ))}
          {resolvedScreen.skipAllowed ? (
            <Pressable
              accessibilityRole="button"
              hitSlop={HIT_SLOP}
              onPress={() => handleNext()}
              style={[styles.topBtn, { alignItems: 'flex-end' }]}
            >
              <Text style={[styles.topBtnText, { color: theme.textSecondary }]}>Skip</Text>
            </Pressable>
          ) : onDismiss ? (
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="Close"
              hitSlop={HIT_SLOP}
              onPress={() => {
                client.track({
                  event: 'flow_dismissed',
                  flowId: flow.id,
                  variantId: flow.variantId,
                  placement: flow.placement,
                  screenId: resolvedScreen.id,
                });
                onDismiss();
              }}
              style={[styles.topBtn, { alignItems: 'flex-end' }]}
            >
              <Text style={[styles.topBtnText, { color: theme.textSecondary }]}>✕</Text>
            </Pressable>
          ) : headerRightBlocks.length === 0 ? (
            <View style={styles.topBtn} />
          ) : null}
        </View>
      </View>

      {/* Keeps the button above the iPhone keyboard. On Android, the app's window setting decides. */}
      <KeyboardAvoidingView style={styles.body} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
        {/* A new one for each screen, so every screen starts at the top. */}
        <ScrollView
          key={resolvedScreen.id}
          contentContainerStyle={styles.scrollContent}
          keyboardShouldPersistTaps="handled"
        >
          <Animated.View
            style={{
              flex: 1,
              justifyContent,
              opacity: fadeAnim,
              transform: [{ translateX }, { translateY }, { scale: scaleAnim }],
              gap: resolvedScreen.contentGap ?? 12,
            }}
          >
            {bodyBlocks.map((block) => (
              <MemoBlock key={block.id} block={block} inSlot="body" {...blockProps} />
            ))}
          </Animated.View>
        </ScrollView>

        {(!resolvedScreen.hideCta || footerBlocks.length > 0) && (
          <View style={[styles.footer, { gap: 10 }]}>
            {!resolvedScreen.hideCta && (
              <AnimatedElementWrapper
                animation={ctaStyle?.animation}
                triggerKey={resolvedScreen.id}
              >
                <Pressable
                  accessibilityRole="button"
                  disabled={!canContinue}
                  onPress={() => handleNext()}
                  style={({ pressed }) => [
                    styles.ctaButton,
                    {
                      backgroundColor: ctaStyle?.backgroundColor ?? theme.primary,
                      borderRadius: ctaStyle?.cornerRadius ?? theme.radius,
                      height: ctaStyle?.heightPx ?? 52,
                      alignSelf: ctaAlignSelf,
                      width:
                        ctaStyle?.widthMode === 'fixed' && ctaStyle.widthPx
                          ? ctaStyle.widthPx
                          : ctaStyle?.widthMode === 'hug'
                            ? undefined
                            : '100%',
                      paddingHorizontal: ctaStyle?.widthMode === 'hug' ? 28 : 16,
                      transform: [
                        { translateX: ctaStyle?.offsetX ?? 0 },
                        { translateY: ctaStyle?.offsetY ?? 0 },
                        ...(pressed &&
                        (ctaStyle?.animation?.tapEffect === 'scale' ||
                          ctaStyle?.animation?.tapEffect === 'bounce')
                          ? [{ scale: ctaStyle.animation.tapEffect === 'bounce' ? 0.93 : 0.96 }]
                          : []),
                      ],
                      opacity:
                        ((ctaStyle?.opacity ?? 100) / 100) * (!canContinue ? 0.45 : pressed ? 0.88 : 1),
                    },
                  ]}
                >
                  <Text style={[styles.ctaText, { color: ctaStyle?.textColor ?? theme.primaryText }]}>
                    {interpolateCopy(resolvedScreen.ctaLabel, session.answers, session.attributes, labels)}
                  </Text>
                </Pressable>
              </AnimatedElementWrapper>
            )}
            {footerBlocks.map((block) => (
              <MemoBlock key={block.id} block={block} inSlot="footer" {...blockProps} />
            ))}
          </View>
        )}
      </KeyboardAvoidingView>
    </SafeAreaView>
    </ReduceMotionContext.Provider>
  );
}

/** Small text buttons are easier to hit than they look. */
const HIT_SLOP = 12;

/** What screen readers say for a quiz option: not its emoji, or the mark that shows it's picked. */
const optionLabel = (label: string, subtitle?: string): string => (subtitle ? `${label}, ${subtitle}` : label);

const ICON3D_FALLBACK_EMOJI: Record<string, string> = {
  rocket: '🚀',
  shield: '🛡️',
  sparkle: '✨',
  trophy: '🏆',
  bell: '🔔',
  brain: '🧠',
  flame: '🔥',
  heart: '🤍',
  compass: '🧭',
  crown: '👑',
  chart: '📈',
  lock: '🔒',
};

function NativeMediaView({
  media,
  theme,
  nextImageBaseUrl,
  assetResolver,
  renderLottie,
}: {
  media?: VisualMedia;
  theme: Theme;
  nextImageBaseUrl?: string;
  assetResolver: Record<string, ImageSourcePropType | unknown>;
  renderLottie?: (props: LottieRenderProps) => React.ReactNode;
}) {
  if (!media) return null;

  switch (media.kind) {
    case 'emoji':
      return <Text style={styles.heroEmoji}>{media.value}</Text>;

    case 'icon3d':
      return (
        <View
          style={[
            styles.icon3dBadge,
            {
              width: media.size,
              height: media.size,
              borderRadius: Math.round(media.size * 0.28),
              backgroundColor: ICON_3D_COLORS[media.name].to,
              borderColor: `${ICON_3D_COLORS[media.name].edge}73`,
            },
            gradientStyle(`linear-gradient(135deg, ${ICON_3D_COLORS[media.name].from}, ${ICON_3D_COLORS[media.name].to})`),
          ]}
        >
          <Text style={{ fontSize: Math.round(media.size * 0.5) }}>
            {ICON3D_FALLBACK_EMOJI[media.name] ?? '✨'}
          </Text>
        </View>
      );

    case 'illustration':
      return <Illustration name={media.name} height={media.height} theme={theme} />;

    case 'image_url':
      return (
        <Image
          source={{
            uri: buildImageUri(
              media.url,
              media.cacheWithNextImage,
              nextImageBaseUrl,
              media.width * 2,
            ),
          }}
          accessibilityLabel={media.alt}
          resizeMode={media.fit}
          style={{
            width: media.width,
            height: media.height,
            borderRadius: theme.radius,
          }}
        />
      );

    case 'device_asset': {
      const localSource = assetResolver[media.assetKey] as ImageSourcePropType | undefined;
      if (!localSource) return null;
      return (
        <Image
          source={localSource}
          accessibilityLabel={media.alt}
          resizeMode="contain"
          style={{
            width: media.width,
            height: media.height,
            borderRadius: theme.radius,
          }}
        />
      );
    }

    case 'lottie_url':
      return renderLottie ? (
        <>
          {renderLottie({
            source: { uri: media.url },
            loop: media.loop,
            speed: media.speed,
            height: media.height,
          })}
        </>
      ) : null;

    case 'lottie_asset': {
      const localLottie = assetResolver[media.assetKey];
      return renderLottie && localLottie ? (
        <>
          {renderLottie({
            source: localLottie,
            loop: media.loop,
            speed: media.speed,
            height: media.height,
          })}
        </>
      ) : null;
    }
  }
}

const VECTOR_ICON_GLYPHS: Record<VectorIconName, string> = {
  theme_auto: '☀',
  sun: '☀',
  moon: '☾',
  arrow_right: '→',
  arrow_left: '←',
  chevron_right: '›',
  chevron_left: '‹',
  close: '✕',
  check: '✓',
  skip_forward: '⏭',
  bell: '🔔',
  sparkles: '✦',
  star: '★',
  heart: '♥',
  shield: '🛡',
  lock: '🔒',
  settings: '⚙',
  info: 'ⓘ',
  help: '?',
  user: '👤',
  home: '⌂',
  bolt: '⚡',
  flame: '🔥',
  globe: '🌐',
  eye: '◉',
  share: '↗',
};

function getNativeIconGlyph(name: VectorIconName, colorMode: ColorMode): string {
  if (name === 'theme_auto') return colorMode === 'dark' ? '☀' : '☾';
  return VECTOR_ICON_GLYPHS[name] ?? '✦';
}

interface BlockHandlers {
  onSetAnswer: (key: string, value: string | string[] | number | boolean) => void;
  /** `newAnswers` are added to the ones the person already gave. */
  onNext: (newAnswers?: AnswerMap) => void;
  onBack: () => void;
  onCompleteNow: () => void;
  onRequestPermission: (type: 'push' | 'att' | 'location') => Promise<void>;
  onAction: (
    action: ElementAction,
    opts?: { permissionType?: 'push' | 'att' | 'location'; url?: string },
  ) => void;
}

interface BlockRendererProps extends BlockHandlers {
  block: Block;
  theme: Theme;
  colorMode: ColorMode;
  inSlot: 'header' | 'body' | 'footer';
  answers: AnswerMap;
  attributes: Record<string, string | number | boolean>;
  labels: OptionLabels;
  nextImageBaseUrl?: string;
  assetResolver: Record<string, ImageSourcePropType | unknown>;
  renderLottie?: (props: LottieRenderProps) => React.ReactNode;
  customScreens: Record<string, React.ComponentType<CustomScreenProps>>;
}

/** Draws a block again only when something it shows changed, so typing or tapping stays quick on long screens. */
const MemoBlock = memo(BlockRenderer, (before, after) =>
  (Object.keys(after) as Array<keyof BlockRendererProps>).every((key) =>
    key === 'answers' ? sameAnswersFor(after.block, before.answers, after.answers) : before[key] === after[key],
  ),
);

function BlockRenderer({
  block,
  theme,
  colorMode,
  inSlot,
  answers,
  attributes,
  labels,
  nextImageBaseUrl,
  assetResolver,
  renderLottie,
  customScreens,
  onSetAnswer,
  onNext,
  onBack,
  onCompleteNow,
  onRequestPermission,
  onAction,
}: BlockRendererProps) {
  const t = (str: string) => interpolateCopy(str, answers, attributes, labels);
  const layout = block.layout;
  const alignSelf =
    layout?.horizontalAlign === 'left'
      ? ('flex-start' as const)
      : layout?.horizontalAlign === 'right'
        ? ('flex-end' as const)
        : ('center' as const);

  const vAlign = inSlot === 'body' ? layout?.verticalAlign ?? 'flow' : 'flow';
  const isPinned = vAlign !== 'flow';
  const hasOffset = Boolean(layout && (layout.offsetX !== 0 || layout.offsetY !== 0));

  const wrapperStyle = {
    opacity: layout ? layout.opacity / 100 : 1,
    paddingHorizontal: layout?.paddingX ?? 0,
    paddingVertical: layout?.paddingY ?? 0,
    ...(isPinned
      ? {
          position: 'absolute' as const,
          left: 0,
          right: 0,
          zIndex: 10,
          ...(vAlign === 'top'
            ? { top: 0 }
            : vAlign === 'bottom'
              ? { bottom: 0 }
              : { top: '45%' as const }),
        }
      : inSlot === 'header'
        ? {
            alignSelf: 'center' as const,
            ...(hasOffset ? { zIndex: 2 } : {}),
          }
        : {
            alignSelf,
            ...(hasOffset ? { zIndex: 2 } : {}),
            width:
              layout?.widthMode === 'fixed' && layout.widthPx
                ? layout.widthPx
                : layout?.widthMode === 'hug'
                  ? undefined
                  : ('100%' as const),
          }),
    transform: layout
      ? [{ translateX: layout.offsetX }, { translateY: layout.offsetY }]
      : undefined,
  };

  const cardSurface = layout?.backgroundColor ?? theme.surface;
  const cardBorder = layout?.borderColor ?? theme.border;
  const elText = layout?.textColor ?? theme.textPrimary;
  const elAccent = layout?.accentColor ?? theme.accent;

  const content = (() => {
    switch (block.type) {
      case 'heading':
        return (
          <Text
            accessibilityRole="header"
            style={{
              fontSize: block.fontSize,
              fontWeight: block.fontWeight,
              textAlign: block.align,
              color: block.textColor ?? elText,
              lineHeight: Math.round(block.fontSize * block.lineHeight),
            }}
          >
            {t(block.text)}
          </Text>
        );

      case 'subtext':
        return (
          <Text
            style={{
              fontSize: block.fontSize,
              fontWeight: block.fontWeight,
              textAlign: block.align,
              color: block.textColor ?? layout?.textColor ?? theme.textSecondary,
              lineHeight: Math.round(block.fontSize * block.lineHeight),
            }}
          >
            {t(block.text)}
          </Text>
        );

      case 'badge': {
        const badgeAlign =
          block.align === 'left'
            ? 'flex-start'
            : block.align === 'right'
              ? 'flex-end'
              : 'center';
        return (
          <View
            style={[
              styles.badge,
              {
                alignSelf: badgeAlign,
                backgroundColor: block.bgColor ?? cardSurface,
                borderColor: block.borderColor ?? cardBorder,
              },
            ]}
          >
            <Text style={[styles.badgeText, { color: block.textColor ?? elAccent }]}>
              {t(block.text)}
            </Text>
          </View>
        );
      }

      case 'media': {
        const alignItems =
          block.align === 'left'
            ? 'flex-start'
            : block.align === 'right'
              ? 'flex-end'
              : 'center';
        return (
          <View
            style={{
              alignItems,
              marginHorizontal: block.fullBleed ? -22 : 0,
            }}
          >
            <NativeMediaView
              media={block.media}
              theme={theme}
              nextImageBaseUrl={nextImageBaseUrl}
              assetResolver={assetResolver}
              renderLottie={renderLottie}
            />
          </View>
        );
      }

      case 'icon': {
        const iconAlign =
          block.align === 'left'
            ? 'flex-start'
            : block.align === 'right'
              ? 'flex-end'
              : 'center';
        const bg =
          block.bgColor ??
          (block.variant === 'filled'
            ? theme.primary
            : block.variant === 'tinted'
              ? cardSurface
              : 'transparent');
        const fg =
          block.iconColor ??
          (block.variant === 'filled'
            ? theme.primaryText
            : block.variant === 'tinted'
              ? elText
              : elText);
        const radius =
          block.shape === 'circle'
            ? 999
            : block.shape === 'rounded'
              ? Math.round(block.containerSize * 0.28)
              : 4;
        const glyph = getNativeIconGlyph(block.icon, colorMode);
        return (
          <View style={{ alignItems: inSlot === 'header' ? 'center' : iconAlign }}>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={block.label ? t(block.label) : block.icon}
              onPress={() =>
                onAction(block.action, { permissionType: block.permissionType, url: block.url })
              }
              style={{
                minWidth: block.containerSize,
                height: block.containerSize,
                paddingHorizontal: block.showLabel && block.label ? 12 : 0,
                borderRadius: radius,
                backgroundColor: bg,
                borderWidth: block.variant === 'outline' || block.variant === 'tinted' ? 1 : 0,
                borderColor: block.borderColor ?? cardBorder,
                flexDirection: 'row',
                alignItems: 'center',
                justifyContent: 'center',
                gap: 6,
              }}
            >
              <Text style={{ fontSize: block.size, color: fg }}>{glyph}</Text>
              {block.showLabel && block.label ? (
                <Text style={{ fontSize: 13, fontWeight: '600', color: fg }}>
                  {t(block.label)}
                </Text>
              ) : null}
            </Pressable>
          </View>
        );
      }

      case 'switch': {
        const isThemeSwitch = block.action === 'toggle_theme';
        const answerKey = block.answerKey ?? block.id;
        const checked = isThemeSwitch
          ? colorMode === 'dark'
          : typeof answers[answerKey] === 'boolean'
            ? (answers[answerKey] as boolean)
            : block.defaultChecked;
        const handleToggle = (nextVal: boolean) => {
          if (isThemeSwitch) {
            onAction(nextVal ? 'set_dark_mode' : 'set_light_mode');
          } else if (block.action === 'permission') {
            onSetAnswer(answerKey, nextVal);
            if (nextVal) {
              void onRequestPermission(block.permissionType ?? 'push');
            }
          } else {
            onSetAnswer(answerKey, nextVal);
          }
        };
        const isCompact = block.compact || inSlot === 'header';
        if (isCompact) {
          return (
            <View
              style={{
                flexDirection: 'row',
                alignItems: 'center',
                gap: 6,
                paddingHorizontal: 10,
                paddingVertical: 4,
                borderRadius: 999,
                backgroundColor: block.bgColor ?? cardSurface,
                borderWidth: 1,
                borderColor: cardBorder,
              }}
            >
              <Text style={{ fontSize: 12, fontWeight: '600', color: block.textColor ?? elText }}>
                {t(block.label)}
              </Text>
              <Switch
                accessibilityLabel={t(block.label)}
                value={checked}
                onValueChange={handleToggle}
                trackColor={{
                  false: block.inactiveTrackColor ?? cardBorder,
                  true: block.activeTrackColor ?? theme.primary,
                }}
                thumbColor={block.thumbColor ?? '#FFFFFF'}
              />
            </View>
          );
        }
        return (
          <View
            style={[
              styles.optionCard,
              {
                backgroundColor: block.bgColor ?? cardSurface,
                borderColor: cardBorder,
                borderRadius: layout?.cornerRadius ?? theme.radius,
                justifyContent: 'space-between',
              },
            ]}
          >
            <View style={{ flex: 1 }}>
              <Text style={[styles.optionLabel, { color: block.textColor ?? elText }]}>
                {t(block.label)}
              </Text>
              {block.subtitle ? (
                <Text style={[styles.optionSub, { color: theme.textSecondary }]}>
                  {t(block.subtitle)}
                </Text>
              ) : null}
            </View>
            <Switch
              accessibilityLabel={t(block.label)}
              value={checked}
              onValueChange={handleToggle}
              trackColor={{
                false: block.inactiveTrackColor ?? cardBorder,
                true: block.activeTrackColor ?? theme.primary,
              }}
              thumbColor={block.thumbColor ?? '#FFFFFF'}
            />
          </View>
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
        const isSmall = block.size === 'sm' || inSlot === 'header';
        const btnHeight = layout?.heightPx ?? (isSmall ? 34 : block.size === 'lg' ? 54 : 48);
        return (
          <Pressable
            accessibilityRole="button"
            onPress={() =>
              onAction(block.action, { permissionType: block.permissionType, url: block.url })
            }
            style={[
              styles.ctaButton,
              {
                height: btnHeight,
                paddingHorizontal: isSmall ? 12 : 18,
                flexDirection: 'row',
                gap: 6,
                backgroundColor: bg,
                borderRadius: layout?.cornerRadius ?? (isSmall ? 999 : theme.radius),
                borderWidth: block.variant === 'secondary' ? 1 : 0,
                borderColor: block.borderColor ?? cardBorder,
              },
            ]}
          >
            {block.icon ? (
              <Text style={{ fontSize: isSmall ? 13 : 16, color: fg }}>
                {getNativeIconGlyph(block.icon, colorMode)}
              </Text>
            ) : null}
            <Text style={[styles.ctaText, { fontSize: isSmall ? 13 : 16, color: fg }]}>
              {t(block.label)}
            </Text>
          </Pressable>
        );
      }

      case 'spacer':
        return (
          <View style={{ height: block.heightPx, justifyContent: 'center' }}>
            {block.showDivider && (
              <View
                style={{
                  height: 1,
                  backgroundColor: block.dividerColor ?? cardBorder,
                  width: '100%',
                }}
              />
            )}
          </View>
        );

      case 'hero': {
        const alignItems =
          block.align === 'left'
            ? 'flex-start'
            : block.align === 'right'
              ? 'flex-end'
              : 'center';
        return (
          <View style={[styles.hero, { alignItems }]}>
            {block.badge && (
              <View
                style={[styles.badge, { backgroundColor: cardSurface, borderColor: cardBorder }]}
              >
                <Text style={[styles.badgeText, { color: elAccent }]}>{t(block.badge)}</Text>
              </View>
            )}
            {block.media ? (
              <NativeMediaView
                media={block.media}
                theme={theme}
                nextImageBaseUrl={nextImageBaseUrl}
                assetResolver={assetResolver}
                renderLottie={renderLottie}
              />
            ) : (
              block.emoji && <Text style={styles.heroEmoji}>{block.emoji}</Text>
            )}
            <Text accessibilityRole="header" style={[styles.title, { color: elText, textAlign: block.align }]}>
              {t(block.title)}
            </Text>
            {block.subtitle && (
              <Text style={[styles.subtitle, { color: theme.textSecondary, textAlign: block.align }]}>
                {t(block.subtitle)}
              </Text>
            )}
          </View>
        );
      }

      case 'quiz_single': {
        const selected = answers[block.answerKey];
        return (
          <View style={{ gap: 10 }}>
            {block.question ? (
              <Text accessibilityRole="header" style={[styles.title, { color: elText }]}>{t(block.question)}</Text>
            ) : null}
            {block.subtitle ? (
              <Text style={[styles.subtitle, { color: theme.textSecondary }]}>
                {t(block.subtitle)}
              </Text>
            ) : null}
            <View style={{ gap: 10 }}>
              {block.options.map((opt) => {
                const isSelected = selected === opt.id;
                return (
                  <Pressable
                    key={opt.id}
                    accessibilityRole="radio"
                    accessibilityLabel={optionLabel(t(opt.label), opt.subtitle && t(opt.subtitle))}
                    accessibilityState={{ checked: isSelected }}
                    onPress={() => {
                      onSetAnswer(block.answerKey, opt.id);
                      if (block.autoAdvance) {
                        onNext({ [block.answerKey]: opt.id });
                      }
                    }}
                    style={[
                      styles.optionCard,
                      {
                        backgroundColor: isSelected ? theme.surfaceActive : cardSurface,
                        borderColor: isSelected ? theme.primary : cardBorder,
                        borderRadius: layout?.cornerRadius ?? theme.radius,
                      },
                    ]}
                  >
                    {opt.emoji && <Text style={styles.optionEmoji}>{opt.emoji}</Text>}
                    <View style={{ flex: 1 }}>
                      <Text style={[styles.optionLabel, { color: elText }]}>
                        {t(opt.label)}
                      </Text>
                      {opt.subtitle && (
                        <Text style={[styles.optionSub, { color: theme.textSecondary }]}>
                          {t(opt.subtitle)}
                        </Text>
                      )}
                    </View>
                  </Pressable>
                );
              })}
            </View>
          </View>
        );
      }

      case 'quiz_multi': {
        const selectedList = Array.isArray(answers[block.answerKey])
          ? (answers[block.answerKey] as string[])
          : [];
        const toggle = (id: string) => {
          const exists = selectedList.includes(id);
          const next = exists
            ? selectedList.filter((item) => item !== id)
            : [...selectedList, id];
          onSetAnswer(block.answerKey, next);
        };
        return (
          <View style={{ gap: 10 }}>
            {block.question ? (
              <Text accessibilityRole="header" style={[styles.title, { color: elText }]}>{t(block.question)}</Text>
            ) : null}
            {block.subtitle ? (
              <Text style={[styles.subtitle, { color: theme.textSecondary }]}>
                {t(block.subtitle)}
              </Text>
            ) : null}
            <View style={{ gap: 10 }}>
              {block.options.map((opt) => {
                const isSelected = selectedList.includes(opt.id);
                return (
                  <Pressable
                    key={opt.id}
                    accessibilityRole="checkbox"
                    accessibilityLabel={optionLabel(t(opt.label), opt.subtitle && t(opt.subtitle))}
                    accessibilityState={{ checked: isSelected }}
                    onPress={() => toggle(opt.id)}
                    style={[
                      styles.optionCard,
                      {
                        backgroundColor: isSelected ? theme.surfaceActive : cardSurface,
                        borderColor: isSelected ? theme.primary : cardBorder,
                        borderRadius: layout?.cornerRadius ?? theme.radius,
                      },
                    ]}
                  >
                    {opt.emoji && <Text style={styles.optionEmoji}>{opt.emoji}</Text>}
                    <View style={{ flex: 1 }}>
                      <Text style={[styles.optionLabel, { color: elText }]}>
                        {t(opt.label)}
                      </Text>
                      {opt.subtitle && (
                        <Text style={[styles.optionSub, { color: theme.textSecondary }]}>
                          {t(opt.subtitle)}
                        </Text>
                      )}
                    </View>
                    <Text style={{ color: isSelected ? elAccent : theme.textSecondary }}>
                      {isSelected ? '✓' : '○'}
                    </Text>
                  </Pressable>
                );
              })}
            </View>
          </View>
        );
      }

      case 'text_input':
        return (
          <View style={{ gap: 10 }}>
            {block.label ? (
              <Text accessibilityRole="header" style={[styles.title, { color: elText }]}>{t(block.label)}</Text>
            ) : null}
            {block.subtitle ? (
              <Text style={[styles.subtitle, { color: theme.textSecondary }]}>
                {t(block.subtitle)}
              </Text>
            ) : null}
            <TextInput
              accessibilityLabel={block.label ? t(block.label) : block.placeholder}
              value={
                typeof answers[block.answerKey] === 'string'
                  ? (answers[block.answerKey] as string)
                  : ''
              }
              onChangeText={(val) => onSetAnswer(block.answerKey, val)}
              placeholder={block.placeholder}
              placeholderTextColor={theme.textSecondary}
              style={[
                styles.input,
                {
                  backgroundColor: cardSurface,
                  borderColor: cardBorder,
                  color: elText,
                  borderRadius: layout?.cornerRadius ?? theme.radius,
                },
              ]}
            />
          </View>
        );

      case 'social_proof':
        return (
          <View style={{ gap: 12 }}>
            <Text style={[styles.ratingText, { color: elAccent }]}>
              {'★'.repeat(Math.round(block.rating))} {block.rating.toFixed(1)} ·{' '}
              {block.ratingCountLabel}
            </Text>
            {block.headline ? (
              <Text accessibilityRole="header" style={[styles.title, { color: elText }]}>{t(block.headline)}</Text>
            ) : null}
            {block.testimonials.map((item, idx) => (
              <View
                key={idx}
                style={[
                  styles.testimonialCard,
                  {
                    backgroundColor: cardSurface,
                    borderColor: cardBorder,
                    borderRadius: layout?.cornerRadius ?? theme.radius,
                  },
                ]}
              >
                <Text style={[styles.quoteText, { color: elText }]}>
                  “{t(item.quote)}”
                </Text>
                <Text style={[styles.authorText, { color: theme.textSecondary }]}>
                  — {item.author}
                  {item.role ? `, ${item.role}` : ''}
                </Text>
              </View>
            ))}
          </View>
        );

      case 'loader':
        return (
          <LoaderBlockView
            block={block}
            theme={{
              ...theme,
              surface: cardSurface,
              border: cardBorder,
              textPrimary: elText,
              accent: elAccent,
            }}
            t={t}
            onComplete={() => onNext()}
          />
        );

      case 'permission':
        return (
          <View style={[styles.hero, { alignItems: 'center', gap: 12 }]}>
            {block.media ? (
              <NativeMediaView
                media={block.media}
                theme={theme}
                nextImageBaseUrl={nextImageBaseUrl}
                assetResolver={assetResolver}
                renderLottie={renderLottie}
              />
            ) : (
              block.emoji && <Text style={styles.heroEmoji}>{block.emoji}</Text>
            )}
            {block.title ? (
              <Text accessibilityRole="header" style={[styles.title, { color: elText, textAlign: 'center' }]}>
                {t(block.title)}
              </Text>
            ) : null}
            {block.description ? (
              <Text style={[styles.subtitle, { color: theme.textSecondary, textAlign: 'center' }]}>
                {t(block.description)}
              </Text>
            ) : null}
            <Pressable
              accessibilityRole="button"
              onPress={() => void onRequestPermission(block.permissionType)}
              style={[
                styles.ctaButton,
                { backgroundColor: layout?.backgroundColor ?? theme.primary, borderRadius: theme.radius, width: '100%' },
              ]}
            >
              <Text style={[styles.ctaText, { color: layout?.textColor ?? theme.primaryText }]}>
                {t(block.allowLabel)}
              </Text>
            </Pressable>
            <Pressable accessibilityRole="button" hitSlop={HIT_SLOP} onPress={() => onNext()} style={{ paddingVertical: 8 }}>
              <Text style={{ color: theme.textSecondary, fontSize: 15 }}>{t(block.skipLabel)}</Text>
            </Pressable>
          </View>
        );

      case 'feature_list':
        return (
          <View style={{ gap: 12 }}>
            {block.headline ? (
              <Text accessibilityRole="header" style={[styles.title, { color: elText }]}>{t(block.headline)}</Text>
            ) : null}
            {block.subtitle ? (
              <Text style={[styles.subtitle, { color: theme.textSecondary }]}>
                {t(block.subtitle)}
              </Text>
            ) : null}
            <View style={{ gap: 10 }}>
              {block.items.map((item) => (
                <View
                  key={item.id}
                  style={[
                    styles.optionCard,
                    {
                      backgroundColor: cardSurface,
                      borderColor: cardBorder,
                      borderRadius: layout?.cornerRadius ?? theme.radius,
                    },
                  ]}
                >
                  <Text style={{ fontSize: 20, color: elAccent }}>{item.icon}</Text>
                  <View style={{ flex: 1 }}>
                    <Text style={[styles.optionLabel, { color: elText }]}>
                      {t(item.title)}
                    </Text>
                    {item.description && (
                      <Text style={[styles.optionSub, { color: theme.textSecondary }]}>
                        {t(item.description)}
                      </Text>
                    )}
                  </View>
                </View>
              ))}
            </View>
          </View>
        );

      case 'media_showcase':
        return (
          <View style={[styles.hero, { alignItems: 'center' }]}>
            <NativeMediaView
              media={block.media}
              theme={theme}
              nextImageBaseUrl={nextImageBaseUrl}
              assetResolver={assetResolver}
              renderLottie={renderLottie}
            />
            {block.captionBadge && (
              <View
                style={[styles.badge, { backgroundColor: cardSurface, borderColor: cardBorder }]}
              >
                <Text style={[styles.badgeText, { color: elAccent }]}>
                  {t(block.captionBadge)}
                </Text>
              </View>
            )}
            {block.title ? (
              <Text accessibilityRole="header" style={[styles.title, { color: elText, textAlign: 'center' }]}>
                {t(block.title)}
              </Text>
            ) : null}
            {block.description ? (
              <Text style={[styles.subtitle, { color: theme.textSecondary, textAlign: 'center' }]}>
                {t(block.description)}
              </Text>
            ) : null}
          </View>
        );

      case 'comparison':
        return (
          <View style={{ gap: 12 }}>
            {block.headline ? (
              <Text accessibilityRole="header" style={[styles.title, { color: elText }]}>{t(block.headline)}</Text>
            ) : null}
            <View style={{ gap: 8 }}>
              {block.rows.map((row) => (
                <View
                  key={row.id}
                  style={[
                    styles.testimonialCard,
                    {
                      backgroundColor: cardSurface,
                      borderColor: cardBorder,
                      borderRadius: layout?.cornerRadius ?? theme.radius,
                    },
                  ]}
                >
                  <Text style={[styles.optionLabel, { color: elText }]}>
                    {t(row.metric)}
                  </Text>
                  <View
                    style={{
                      flexDirection: 'row',
                      justifyContent: 'space-between',
                      marginTop: 4,
                    }}
                  >
                    <Text style={{ color: theme.textSecondary, fontSize: 13 }}>
                      {block.beforeLabel}: {row.before}
                    </Text>
                    <Text style={{ color: elAccent, fontWeight: '700', fontSize: 13 }}>
                      {block.afterLabel}: {row.after}
                    </Text>
                  </View>
                </View>
              ))}
            </View>
          </View>
        );

      case 'paywall_handoff':
        return (
          <View style={{ gap: 12 }}>
            {block.badge && (
              <View
                style={[
                  styles.badge,
                  {
                    alignSelf: 'flex-start',
                    backgroundColor: cardSurface,
                    borderColor: cardBorder,
                  },
                ]}
              >
                <Text style={[styles.badgeText, { color: elAccent }]}>{t(block.badge)}</Text>
              </View>
            )}
            {block.headline ? (
              <Text accessibilityRole="header" style={[styles.title, { color: elText }]}>{t(block.headline)}</Text>
            ) : null}
            <View style={{ gap: 10 }}>
              {block.timeline.map((step) => (
                <View
                  key={step.id}
                  style={[
                    styles.optionCard,
                    {
                      backgroundColor: cardSurface,
                      borderColor: cardBorder,
                      borderRadius: layout?.cornerRadius ?? theme.radius,
                    },
                  ]}
                >
                  <View
                    style={{
                      paddingHorizontal: 10,
                      paddingVertical: 6,
                      borderRadius: 8,
                      backgroundColor: theme.surfaceActive,
                    }}
                  >
                    <Text style={{ color: elAccent, fontWeight: '700', fontSize: 12 }}>
                      {step.day}
                    </Text>
                  </View>
                  <View style={{ flex: 1 }}>
                    <Text style={[styles.optionLabel, { color: elText }]}>
                      {t(step.title)}
                    </Text>
                    <Text style={[styles.optionSub, { color: theme.textSecondary }]}>
                      {t(step.subtitle)}
                    </Text>
                  </View>
                </View>
              ))}
            </View>
          </View>
        );

      case 'custom': {
        const Component = customScreens[block.componentName];
        if (!Component) return null;
        return (
          <Component
            answers={answers}
            props={block.props}
            onNext={() => onNext()}
            onSetAnswer={onSetAnswer}
          />
        );
      }
    }
  })();

  return (
    <View style={wrapperStyle}>
      <AnimatedElementWrapper animation={layout?.animation} triggerKey={block.id}>
        {content}
      </AnimatedElementWrapper>
    </View>
  );
}

function AnimatedElementWrapper({
  animation,
  triggerKey,
  children,
}: {
  animation?: ElementAnimation;
  triggerKey: string;
  children: React.ReactNode;
}) {
  const entrance = animation?.entrance ?? 'none';
  const loop = animation?.loop ?? 'none';
  const durationMs = animation?.durationMs ?? 380;
  const delayMs = animation?.delayMs ?? 0;
  const easing = animation?.easing ?? 'ease_out';
  const reduceMotion = useContext(ReduceMotionContext);

  const opacity = useRef(new Animated.Value(entrance === 'none' ? 1 : 0)).current;
  const tx = useRef(new Animated.Value(0)).current;
  const ty = useRef(new Animated.Value(0)).current;
  const scale = useRef(new Animated.Value(1)).current;
  const loopVal = useRef(new Animated.Value(0)).current;

  // Before the paint, like the screen's own transition: the main button stays mounted between
  // screens, so it would show for a frame, disappear and then come in.
  useLayoutEffect(() => {
    if (entrance === 'none') {
      opacity.setValue(1);
      tx.setValue(0);
      ty.setValue(0);
      scale.setValue(1);
      return;
    }

    opacity.setValue(0);
    tx.setValue(reduceMotion ? 0 : entrance === 'slide_left' ? 28 : entrance === 'slide_right' ? -28 : 0);
    ty.setValue(reduceMotion ? 0 : entrance === 'slide_up' ? 22 : entrance === 'slide_down' ? -22 : 0);
    scale.setValue(reduceMotion ? 1 : entrance === 'pop' ? 0.72 : entrance === 'scale_in' || entrance === 'blur_in' ? 0.9 : 1);

    const makeMotion = (val: Animated.Value, toValue: number) => motionTo(val, toValue, entrance === 'pop' ? 'spring' : easing, durationMs);
    const anim = Animated.sequence([
      ...(delayMs > 0 ? [Animated.delay(delayMs)] : []),
      Animated.parallel([
        motionTo(opacity, 1, easing === 'spring' ? 'ease_out' : easing, Math.min(durationMs, 360)),
        makeMotion(tx, 0),
        makeMotion(ty, 0),
        makeMotion(scale, 1),
      ]),
    ]);
    anim.start();
    return () => anim.stop();
  }, [triggerKey, entrance, durationMs, delayMs, easing]);

  useEffect(() => {
    loopVal.setValue(0);
    if (loop === 'none' || reduceMotion) return;
    const cycleMs = loop === 'float' ? 1600 : loop === 'pulse' ? 1100 : loop === 'wiggle' ? 900 : 1400;
    const running = Animated.loop(
      Animated.sequence([
        Animated.timing(loopVal, { toValue: 1, duration: cycleMs, useNativeDriver: true }),
        Animated.timing(loopVal, { toValue: 0, duration: cycleMs, useNativeDriver: true }),
      ]),
    );
    running.start();
    return () => running.stop();
  }, [loop, reduceMotion]);

  if (entrance === 'none' && loop === 'none') {
    return <>{children}</>;
  }

  const loopTransforms: Array<Record<string, unknown>> = [];
  let loopOpacity: Animated.AnimatedInterpolation<number> | undefined;

  // Still, at its normal size and angle, with "reduce motion" on.
  const moving = reduceMotion ? 'none' : loop;
  if (moving === 'float') {
    loopTransforms.push({
      translateY: loopVal.interpolate({ inputRange: [0, 1], outputRange: [0, -7] }),
    });
  } else if (moving === 'pulse') {
    loopTransforms.push({
      scale: loopVal.interpolate({ inputRange: [0, 1], outputRange: [1, 1.04] }),
    });
  } else if (moving === 'wiggle') {
    loopTransforms.push({
      rotate: loopVal.interpolate({ inputRange: [0, 0.5, 1], outputRange: ['-3deg', '3deg', '-3deg'] }),
    });
  } else if (moving === 'shimmer') {
    loopOpacity = loopVal.interpolate({ inputRange: [0, 0.5, 1], outputRange: [1, 0.65, 1] });
  }

  return (
    <Animated.View
      style={{
        opacity: loopOpacity ? Animated.multiply(opacity, loopOpacity) : opacity,
        transform: [
          { translateX: tx },
          { translateY: ty },
          { scale },
          ...(loopTransforms as never[]),
        ],
      }}
    >
      {children}
    </Animated.View>
  );
}

function LoaderBlockView({
  block,
  theme,
  t,
  onComplete,
}: {
  block: Extract<Block, { type: 'loader' }>;
  theme: Theme;
  t: (s: string) => string;
  onComplete: () => void;
}) {
  const [stepIndex, setStepIndex] = useState(0);

  useEffect(() => {
    const stepDuration = Math.max(400, Math.floor(block.durationMs / block.steps.length));
    const interval = setInterval(() => {
      setStepIndex((prev) => Math.min(prev + 1, block.steps.length));
    }, stepDuration);

    const doneTimer = setTimeout(() => {
      if (block.autoAdvance) onComplete();
    }, block.durationMs);

    return () => {
      clearInterval(interval);
      clearTimeout(doneTimer);
    };
  }, [block.id]);

  return (
    <View style={{ gap: 14 }}>
      {block.title ? (
        <Text accessibilityRole="header" style={[styles.title, { color: theme.textPrimary, textAlign: 'center' }]}>
          {t(block.title)}
        </Text>
      ) : null}
      <View style={{ gap: 10 }}>
        {block.steps.map((step, idx) => {
          const done = idx < stepIndex;
          return (
            <View
              key={idx}
              style={[
                styles.optionCard,
                {
                  backgroundColor: theme.surface,
                  borderColor: done ? theme.primary : theme.border,
                  borderRadius: theme.radius,
                },
              ]}
            >
              <Text style={{ color: done ? theme.accent : theme.textSecondary }}>
                {done ? '✓' : '•'}
              </Text>
              <Text style={[styles.optionLabel, { color: theme.textPrimary }]}>{t(step)}</Text>
            </View>
          );
        })}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1 },
  topBar: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 18,
    paddingVertical: 12,
    gap: 10,
  },
  topZone: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  topCenterZone: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
  },
  topBtn: { width: 52 },
  topBtnText: { fontSize: 15, fontWeight: '500' },
  progressTrack: { flex: 1, height: 6, borderRadius: 999, overflow: 'hidden' },
  progressFill: { height: '100%', borderRadius: 999 },
  body: { flex: 1 },
  scrollContent: { flexGrow: 1, paddingHorizontal: 22, paddingVertical: 20 },
  hero: { gap: 14 },
  badge: {
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: 999,
    borderWidth: 1,
  },
  badgeText: { fontSize: 11, fontWeight: '700', letterSpacing: 0.8 },
  heroEmoji: { fontSize: 48 },
  icon3dBadge: {
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 1.5,
  },
  title: { fontSize: 28, fontWeight: '700', lineHeight: 34 },
  subtitle: { fontSize: 16, lineHeight: 23 },
  optionCard: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    padding: 16,
    borderWidth: 1.5,
  },
  optionEmoji: { fontSize: 22 },
  optionLabel: { fontSize: 16, fontWeight: '600' },
  optionSub: { fontSize: 13, marginTop: 2 },
  input: {
    borderWidth: 1.5,
    paddingHorizontal: 16,
    paddingVertical: 14,
    fontSize: 16,
  },
  ratingText: { fontSize: 14, fontWeight: '700' },
  testimonialCard: { padding: 16, borderWidth: 1, gap: 8 },
  quoteText: { fontSize: 15, lineHeight: 22 },
  authorText: { fontSize: 13, fontWeight: '500' },
  footer: { paddingHorizontal: 22, paddingBottom: 18, paddingTop: 10 },
  ctaButton: { height: 52, alignItems: 'center', justifyContent: 'center' },
  ctaText: { fontSize: 16, fontWeight: '700' },
});
