import React, { memo, useContext, useEffect, useMemo, useRef, useState } from 'react';
import { Animated, Easing, Image, PanResponder, StyleSheet, Text, View, useWindowDimensions, type GestureResponderEvent } from 'react-native';
import {
  STICKERS,
  STICKER_BOX,
  grownShape,
  patternShapes,
  stickerEdge,
  stickerKind,
  stickerPath,
  type DecorItem,
  type ScreenDecor,
  type StickerName,
  type StickerShape,
  type Theme,
} from '@kopees/core';
import { ReduceMotionContext } from './motion.js';
import { Interactive } from './Interactions.js';
import { useTilt } from './phoneMotion.js';
import { Shape } from './Shape.js';

const EDGE = 4.5;

/** A built-in sticker, an emoji or a picture. Nothing for a name this version doesn't know. */
export const Sticker = memo(function Sticker({ sticker, size, theme, outline = false }: { sticker: string; size: number; theme: Theme; outline?: boolean }) {
  const kind = stickerKind(sticker, STICKERS);
  const hidden = { accessibilityElementsHidden: true, importantForAccessibility: 'no-hide-descendants', pointerEvents: 'none' } as const;

  if (kind === 'none') return null;
  if (kind === 'emoji') {
    return (
      <View {...hidden} style={[styles.middle, { width: size, height: size }]}>
        <Text allowFontScaling={false} style={{ fontSize: size * 0.78, lineHeight: size }}>{sticker}</Text>
      </View>
    );
  }
  if (kind === 'image') {
    return (
      <View {...hidden}>
        <Image
          source={{ uri: sticker }}
          resizeMode="cover"
          style={{ width: size, height: size, borderRadius: size * 0.18, ...(outline ? { borderWidth: Math.max(2, size * 0.045), borderColor: '#FFFFFF' } : null) }}
        />
      </View>
    );
  }

  const scale = size / STICKER_BOX;
  const shapes: readonly StickerShape[] = STICKERS[sticker as StickerName];
  const edge = outline ? stickerEdge(shapes) : [];
  const draw = (list: readonly StickerShape[]) => list.map((shape, i) => <Shape key={i} shape={shape} scale={scale} theme={theme} />);
  return (
    <View {...hidden} style={{ width: size, height: size }}>
      {outline ? (
        <>
          <View needsOffscreenAlphaCompositing style={[StyleSheet.absoluteFill, { top: size * 0.045, opacity: 0.14 }]}>
            {draw(edge.map((s) => grownShape(s, EDGE, '#000000')))}
          </View>
          {draw(edge.map((s) => grownShape(s, EDGE, '#FFFFFF')))}
        </>
      ) : null}
      {draw(shapes)}
    </View>
  );
});

/** A smooth wave over one round of a value that goes from 0 to 1, starting anywhere in the wave. */
function wave(value: Animated.Value, phase: number, amount: number, waves = 1): Animated.AnimatedInterpolation<number> {
  const points = Array.from({ length: 17 }, (_, i) => i / 16);
  return value.interpolate({ inputRange: points, outputRange: points.map((p) => Math.sin((p * waves + phase) * 2 * Math.PI) * amount) });
}

/** A value that goes from 0 to 1 again and again, on the native thread. It stays 0 while `still`. */
export function useRounds(duration: number, still: boolean): Animated.Value {
  const value = useRef(new Animated.Value(0)).current;
  useEffect(() => {
    value.setValue(0);
    if (still) return;
    const running = Animated.loop(Animated.timing(value, { toValue: 1, duration, easing: Easing.linear, useNativeDriver: true }));
    running.start();
    return () => running.stop();
  }, [duration, still]);
  return value;
}

const degrees = (value: Animated.AnimatedInterpolation<number>, limit: number, rotate: number) =>
  value.interpolate({ inputRange: [-limit, limit], outputRange: [`${rotate - limit}deg`, `${rotate + limit}deg`] });

function MovingSticker({ item, index, decor, width, height, theme, onTouch }: {
  item: DecorItem;
  index: number;
  decor: ScreenDecor;
  width: number;
  height: number;
  theme: Theme;
  onTouch: () => void;
}) {
  const reduceMotion = useContext(ReduceMotionContext);
  const motion = item.motion ?? decor.motion;
  const still = reduceMotion || motion === 'still';
  const path = stickerPath(item, index, motion === 'still' ? 'float' : motion, decor.speed);
  const round = useRounds(path.duration, still);
  const passing = !still && (motion === 'fall' || motion === 'rise');

  const appear = useRef(new Animated.Value(reduceMotion || passing ? 1 : 0)).current;
  useEffect(() => {
    if (reduceMotion || passing) return appear.setValue(1);
    const running = Animated.sequence([Animated.delay(90 + index * 55), Animated.spring(appear, { toValue: 1, damping: 11, stiffness: 170, useNativeDriver: true })]);
    running.start();
    return () => running.stop();
  }, [reduceMotion, passing]);

  const drag = useRef(new Animated.ValueXY()).current;
  const touch = useRef(onTouch);
  touch.current = onTouch;
  const pan = useMemo(
    () =>
      PanResponder.create({
        onStartShouldSetPanResponder: () => true,
        onPanResponderTerminationRequest: () => false,
        onPanResponderGrant: () => touch.current(),
        onPanResponderMove: (_event, { dx, dy }) => drag.setValue({ x: dx, y: dy }),
        onPanResponderRelease: (_event, { dx, dy }) => {
          // A tap makes it jump. After a drag it springs back.
          if (Math.hypot(dx, dy) < 6) drag.setValue({ x: 0, y: -16 });
          Animated.spring(drag, { toValue: { x: 0, y: 0 }, friction: 3.2, tension: 70, useNativeDriver: false }).start();
        },
      }),
    [],
  );

  const tilt = useTilt(item.tilt, width);
  // Android draws it as one picture, which cuts off what lies outside: the white edge and its shadow.
  const edge = decor.outline ? item.size * 0.1 : 0;
  const reach = height + item.size * 2;
  const start = passing ? path.phase : 0;
  const falls = motion === 'fall' ? [0, 1] : [1, 0];
  const progress = Math.max(0.001, Math.min(0.998, start));
  const move = [
    ...(passing
      ? [{
          // From its own place to the edge, then from the other edge back to that place.
          translateY: round.interpolate({
            inputRange: [0, 1 - progress, 1 - progress + 0.001, 1],
            outputRange: [progress, 1, 0, progress].map((p) => (falls[0]! + (falls[1]! - falls[0]!) * p) * reach - item.size * 1.5),
          }),
        }]
      : still ? [] : [{ translateY: wave(round, path.phase, 7) }]),
    ...(still ? [{ rotate: `${item.rotate}deg` }] : [
      { translateX: wave(round, path.phase, path.sway, passing ? 2 : 1) },
      { rotate: degrees(wave(round, path.phase + 0.2, Math.abs(path.turn)), Math.abs(path.turn), item.rotate) },
    ]),
    { scale: appear },
  ];

  return (
    <Animated.View
      {...(decor.playful ? { ...pan.panHandlers, onTouchStart: (e: GestureResponderEvent) => e.stopPropagation() } : null)}
      style={{
        position: 'absolute',
        left: (item.x / 100) * width - item.size / 2,
        top: passing ? 0 : (item.y / 100) * height - item.size / 2,
        transform: decor.playful ? drag.getTranslateTransform() : [],
      }}
    >
      <Interactive target={`sticker:${item.id}`}>
        <Animated.View style={tilt}>
        <Animated.View shouldRasterizeIOS renderToHardwareTextureAndroid style={{ padding: edge, margin: -edge, opacity: Animated.multiply(appear.interpolate({ inputRange: [0, 0.4, 1], outputRange: [0, 1, 1], extrapolate: 'clamp' }), item.opacity / 100), transform: move }}>
          <Sticker sticker={item.sticker} size={item.size} theme={theme} outline={decor.outline} />
        </Animated.View>
        </Animated.View>
      </Interactive>
    </Animated.View>
  );
}

/** A screen's pattern and stickers. Not read out by screen readers. */
export const DecorLayer = memo(function DecorLayer({ decor, part, theme, onTouch }: { decor: ScreenDecor; part: 'pattern' | 'stickers'; theme: Theme; onTouch: () => void }) {
  const window = useWindowDimensions();
  const [size, setSize] = useState({ width: window.width, height: window.height });
  const shapes = useMemo(
    () => (part === 'pattern' ? patternShapes(decor.pattern, size.width, size.height, decor.patternColor ?? theme.surface) : []),
    [part, decor.pattern, decor.patternColor, theme.surface, size.width, size.height],
  );
  const passes = (item: DecorItem) => ['fall', 'rise'].includes(item.motion ?? decor.motion);
  const passing = decor.items.filter(passes);
  const placed = decor.items.filter((item) => !passes(item));
  const draw = (item: DecorItem) => (
    <MovingSticker
      key={item.id}
      item={item}
      index={decor.items.indexOf(item)}
      decor={decor}
      width={size.width}
      height={passes(item) ? (size.height * decor.area) / 100 : size.height}
      theme={theme}
      onTouch={onTouch}
    />
  );
  return (
    <View
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
      pointerEvents={part === 'stickers' && decor.playful ? 'box-none' : 'none'}
      style={[StyleSheet.absoluteFill, styles.clip]}
      onLayout={({ nativeEvent: { layout } }) => {
        if (Math.abs(layout.width - size.width) > 1 || Math.abs(layout.height - size.height) > 1) setSize({ width: layout.width, height: layout.height });
      }}
    >
      {part === 'pattern' ? (
        <View style={[StyleSheet.absoluteFill, { opacity: decor.patternOpacity / 100 }]}>
          {shapes.map((shape, i) => <Shape key={i} shape={shape} scale={1} theme={theme} />)}
        </View>
      ) : (
        <>
          <View pointerEvents="box-none" style={[styles.clip, styles.top, { height: (size.height * decor.area) / 100 }]}>{passing.map(draw)}</View>
          {placed.map(draw)}
        </>
      )}
    </View>
  );
});

const styles = StyleSheet.create({
  middle: { alignItems: 'center', justifyContent: 'center' },
  top: { position: 'absolute', top: 0, left: 0, right: 0 },
  clip: { overflow: 'hidden' },
});
