import React, { createContext, useContext, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { Animated, Easing, Image, Pressable, StyleSheet, View, useWindowDimensions } from 'react-native';
import {
  REST_POSE,
  STEP_CURVES,
  HOLD_MS,
  interactionEnd,
  interactionForHold,
  interactionForTap,
  letsTapsThrough,
  interactionTimeline,
  poseAt,
  stepTarget,
  type BackgroundLayer,
  type Block,
  type Interaction,
  type Pose,
  type Screen,
} from '@kopees/core';
import { useTilt } from './phoneMotion.js';
import { createSounds, type PlaySound } from './sounds.js';

type Values = Record<keyof Pose, Animated.Value>;
type Size = { width: number; height: number };

const KEYS = Object.keys(REST_POSE) as Array<keyof Pose>;
/** With "reduce motion" on, things don't travel: they fade to how they end. */
const REDUCED_MS = 220;

export interface Interactions {
  /** The moving style of a block, sticker, layer or the main button. Undefined when nothing moves it. */
  styleOf: (target: string) => object | undefined;
  /** Starts an interaction. False when it can't start now. */
  play: (interaction: Interaction) => boolean;
}

/** Runs a screen's interactions. `onEnd` gets what happens after the last step. */
export function useInteractions(screen: Screen | undefined, size: Size, reduceMotion: boolean, onEnd: (interaction: Interaction) => void, playSound?: PlaySound): Interactions {
  const latest = useRef({ onEnd, reduceMotion, playSound });
  latest.current = { onEnd, reduceMotion, playSound };
  const [sounds] = useState(() => createSounds(() => latest.current.playSound));
  const screenId = screen?.id;
  const interactions = screen?.interactions;

  const player = useMemo(() => {
    const values = new Map<string, Values>();
    for (const target of new Set(interactions?.flatMap((i) => i.steps.map(stepTarget)))) {
      values.set(target, Object.fromEntries(KEYS.map((key) => [key, new Animated.Value(REST_POSE[key])])) as Values);
    }
    const poses = new Map<string, Pose>();
    let running: { interaction: Interaction; animation: Animated.CompositeAnimation | null; timer: ReturnType<typeof setTimeout>; finish: () => void } | null = null;
    let last: string | null = null;

    const stop = () => {
      if (!running) return;
      clearTimeout(running.timer);
      running.animation?.stop();
      running = null;
    };
    const show = (target: string, pose: Pose) => {
      poses.set(target, pose);
      for (const key of KEYS) values.get(target)?.[key].setValue(pose[key]);
    };

    const play = (interaction: Interaction): boolean => {
      if (running && running.interaction.on !== 'open') return false;
      // A tap while the opening still plays: the opening is over at once.
      if (running) {
        const { finish } = running;
        stop();
        finish();
      }
      const { steps, totalMs } = interactionTimeline(interaction);
      const targets = [...new Set(steps.map((s) => s.target))];
      // The second time, it starts over.
      if (last === interaction.id) for (const target of targets) show(target, REST_POSE);
      last = interaction.id;
      const finish = () => {
        for (const target of targets) show(target, poseAt(steps, target, Number.MAX_SAFE_INTEGER, poses.get(target)));
      };

      const reduced = latest.current.reduceMotion;
      const moves: Animated.CompositeAnimation[] = [];
      if (reduced) {
        for (const target of targets) {
          const end = poseAt(steps, target, Number.MAX_SAFE_INTEGER, poses.get(target));
          const own = values.get(target)!;
          for (const key of KEYS) if (key !== 'opacity') own[key].setValue(end[key]);
          moves.push(Animated.timing(own.opacity, { toValue: end.opacity, duration: Math.min(REDUCED_MS, totalMs), useNativeDriver: true }));
        }
      } else {
        for (const { step, target, startMs, endMs } of steps) {
          const [x1, y1, x2, y2] = STEP_CURVES[step.easing];
          for (const key of KEYS) {
            const toValue = step[key];
            if (toValue === undefined) continue;
            const value = values.get(target)![key];
            // At once, before the screen is drawn: something can start out of sight.
            if (endMs === 0) value.setValue(toValue);
            else moves.push(Animated.timing(value, { toValue, delay: startMs, duration: endMs - startMs, easing: Easing.bezier(x1, y1, x2, y2), useNativeDriver: true }));
          }
        }
      }
      const animation = moves.length > 0 ? Animated.parallel(moves, { stopTogether: false }) : null;
      const timer = setTimeout(() => {
        running = null;
        finish();
        latest.current.onEnd(interaction);
      }, reduced ? Math.min(REDUCED_MS, totalMs) : totalMs);
      running = { interaction, animation, timer, finish };
      sounds.play(interaction.sound);
      animation?.start();
      return true;
    };
    return { values, play, stop };
  }, [screenId, interactions]);

  useLayoutEffect(() => {
    const opening = interactions?.find((i) => i.on === 'open');
    if (opening) player.play(opening);
    return () => {
      player.stop();
      sounds.leaveScreen();
    };
  }, [player]);
  useEffect(() => sounds.close, [sounds]);

  return useMemo(
    () => ({
      play: player.play,
      styleOf: (target) => {
        const own = player.values.get(target);
        if (!own) return undefined;
        const across = (value: Animated.Value, length: number) => value.interpolate({ inputRange: [0, 100], outputRange: [0, length] });
        return {
          opacity: own.opacity.interpolate({ inputRange: [0, 100], outputRange: [0, 1], extrapolate: 'clamp' }),
          transform: [
            { translateX: across(own.x, size.width) },
            { translateY: across(own.y, size.height) },
            { scale: own.scale.interpolate({ inputRange: [0, 1], outputRange: [0, 1], extrapolateLeft: 'clamp' }) },
            { rotate: own.rotate.interpolate({ inputRange: [0, 360], outputRange: ['0deg', '360deg'] }) },
          ],
        };
      },
    }),
    [player, size.width, size.height],
  );
}

/** The screen's interactions, and how to start the one of an element. */
export const InteractionContext = createContext<{ screen: Screen | undefined; styleOf: Interactions['styleOf']; onTap: (interaction: Interaction) => void }>({
  screen: undefined,
  styleOf: () => undefined,
  onTap: () => {},
});

export function useTapInteraction(blockId: string): (() => void) | undefined {
  const { screen, onTap } = useContext(InteractionContext);
  const interaction = screen && interactionForTap(screen, blockId);
  return interaction && (() => onTap(interaction));
}

export function useHoldInteraction(blockId: string): (() => void) | undefined {
  const { screen, onTap } = useContext(InteractionContext);
  const interaction = screen && interactionForHold(screen, blockId);
  return interaction && (() => onTap(interaction));
}

/** How a long press works for people who use a screen reader: a double tap, when a tap does nothing else. */
const activate = (action: () => void) => ({ accessibilityActions: [{ name: 'activate' }], onAccessibilityAction: action });

/** Whether a tap on this element is meant for what lies behind it. */
export function useLetsTapsThrough(block: Block): boolean {
  const { screen } = useContext(InteractionContext);
  return !!screen && letsTapsThrough(screen, block);
}

/** Lets an interaction move its children, and a tap or a long press on them start one. */
export function Interactive({ target, onTap, onHold, children }: { target: string; onTap?: () => void; onHold?: () => void; children: React.ReactNode }) {
  const style = useContext(InteractionContext).styleOf(target);
  const content = onTap || onHold ? (
    <Pressable accessibilityRole="button" onPress={onTap} onLongPress={onHold} delayLongPress={HOLD_MS} {...(onHold && !onTap ? activate(onHold) : null)}>{children}</Pressable>
  ) : children;
  return style ? <Animated.View style={style}>{content}</Animated.View> : <>{content}</>;
}

/** Stickers lie behind the content, so a touch on one lands on an area of its size above everything. */
export function StickerTaps({ size }: { size: Size }) {
  const { screen, onTap } = useContext(InteractionContext);
  const items = screen?.decor?.items ?? [];
  const taps = items.flatMap((item) => {
    const tap = screen && interactionForTap(screen, item.id);
    const hold = screen && interactionForHold(screen, item.id);
    const interaction = tap ?? hold;
    return interaction ? [{ interaction, tap, hold, item }] : [];
  });
  if (taps.length === 0) return null;
  return (
    <View pointerEvents="box-none" style={StyleSheet.absoluteFill}>
      {taps.map(({ interaction, tap, hold, item }) => {
        const side = Math.max(44, item.size);
        return (
          <Pressable
            key={item.id}
            accessibilityRole="button"
            accessibilityLabel={interaction.label ?? (interactionEnd(interaction) === 'none' ? 'Play' : 'Continue')}
            onPress={tap && (() => onTap(tap))}
            onLongPress={hold && (() => onTap(hold))}
            delayLongPress={HOLD_MS}
            {...(hold && !tap ? activate(() => onTap(hold)) : null)}
            style={{ position: 'absolute', left: (item.x / 100) * size.width - side / 2, top: (item.y / 100) * size.height - side / 2, width: side, height: side }}
          />
        );
      })}
    </View>
  );
}

function LayerPicture({ layer, blurPx, onError }: { layer: BackgroundLayer; blurPx: number; onError: () => void }) {
  const tilt = useTilt(layer.tilt, useWindowDimensions().width, true);
  return (
    <Animated.View style={[StyleSheet.absoluteFill, tilt]}>
      <Image source={{ uri: layer.url }} blurRadius={blurPx} resizeMode="cover" style={StyleSheet.absoluteFill} onError={onError} />
    </Animated.View>
  );
}

/** A background in parts. If one can't load, `flat` (the whole picture) is shown instead. */
export function BackgroundLayers({ layers, blurPx, flat }: { layers: BackgroundLayer[]; blurPx: number; flat: React.ReactNode }) {
  const { styleOf } = useContext(InteractionContext);
  const [failed, setFailed] = useState(false);
  const urls = layers.map((l) => l.url).join(' ');
  useEffect(() => setFailed(false), [urls]);
  if (failed) return <>{flat}</>;
  return (
    <>
      {layers.map((layer) => (
        <Animated.View key={layer.id} style={[StyleSheet.absoluteFill, styleOf(`layer:${layer.id}`)]}>
          <LayerPicture layer={layer} blurPx={blurPx} onError={() => setFailed(true)} />
        </Animated.View>
      ))}
    </>
  );
}
