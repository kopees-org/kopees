import React, { memo } from 'react';
import { Platform, StyleSheet, View, type ViewStyle } from 'react-native';
import {
  backgroundFillCss,
  darkerAccent,
  getBackgroundFillFallbackHex,
  hasGradient,
  shapePieces,
  type IllustrationShape,
  type Shape as ShapeSpec,
  type Theme,
} from '@kopees/core';

/**
 * A CSS gradient, for React Native 0.76 or later with the New Architecture. Others ignore it, so
 * always set a `backgroundColor` too.
 */
export const gradientStyle = (css: string): ViewStyle => ({ experimental_backgroundImage: css }) as ViewStyle;

/** Whether this phone draws `gradientStyle`: React Native 0.76 or later with the New Architecture. */
export const canDrawGradients = ((): boolean => {
  const version = (Platform.constants as { reactNativeVersion?: { major: number; minor: number } } | undefined)?.reactNativeVersion;
  return Boolean(version && (version.major > 0 || version.minor >= 76)) && 'nativeFabricUIManager' in globalThis;
})();

/** One shape of a drawing, with plain views, so the SDK needs no SVG library. */
export const Shape = memo(function Shape({ shape, scale: s, theme }: { shape: IllustrationShape; scale: number; theme: Theme }) {
  const color = (c: string | undefined) => (c === 'primary' ? theme.primary : c === 'accent' || c === 'blend' ? theme.accent : c);

  if (shape.kind === 'line') {
    const w = shape.width * s;
    // One group with the opacity, so the places where two pieces meet don't look darker.
    return (
      <View needsOffscreenAlphaCompositing={shape.opacity !== undefined && shape.opacity < 1} style={[StyleSheet.absoluteFill, { opacity: shape.opacity ?? 1 }]}>
        {shape.points.slice(1).map(([x2, y2], i) => {
          const [x1, y1] = shape.points[i]!;
          const length = Math.hypot(x2 - x1, y2 - y1) * s + w;
          return (
            <View
              key={i}
              style={{
                position: 'absolute',
                left: ((x1 + x2) / 2) * s - length / 2,
                top: ((y1 + y2) / 2) * s - w / 2,
                width: length,
                height: w,
                borderRadius: w / 2,
                backgroundColor: color(shape.color),
                transform: [{ rotate: `${Math.atan2(y2 - y1, x2 - x1)}rad` }],
              }}
            />
          );
        })}
      </View>
    );
  }

  if (shape.kind === 'triangle') {
    // Views turn around their middle, so put that where turning around the tip would.
    const turn = ((shape.rotate ?? 0) * Math.PI) / 180;
    const middleX = shape.x - (Math.sin(turn) * shape.length) / 2;
    const middleY = shape.y + (Math.cos(turn) * shape.length) / 2;
    return (
      <View
        style={{
          position: 'absolute',
          left: (middleX - shape.base / 2) * s,
          top: (middleY - shape.length / 2) * s,
          width: 0,
          height: 0,
          opacity: shape.opacity ?? 1,
          borderLeftWidth: (shape.base / 2) * s,
          borderRightWidth: (shape.base / 2) * s,
          borderBottomWidth: shape.length * s,
          borderLeftColor: 'transparent',
          borderRightColor: 'transparent',
          borderBottomColor: color(shape.fill),
          transform: [{ rotate: `${shape.rotate ?? 0}deg` }],
        }}
      />
    );
  }

  const stroke = shape.strokeWidth ?? 0;
  const shared: ViewStyle = {
    position: 'absolute',
    opacity: shape.opacity ?? 1,
    backgroundColor: color(shape.fill),
    ...(shape.stroke ? { borderColor: color(shape.stroke), borderWidth: stroke * s } : null),
    ...(shape.fill === 'blend' ? gradientStyle(`linear-gradient(135deg, ${theme.accent}, ${darkerAccent(theme.accent)})`) : null),
  };

  if (shape.kind === 'oval') {
    // A border is drawn inside a view, and centered on the edge in SVG. An oval is a stretched circle.
    const r = shape.rx + stroke / 2;
    return (
      <View
        style={[
          shared,
          {
            left: (shape.cx - r) * s,
            top: (shape.cy - r) * s,
            width: 2 * r * s,
            height: 2 * r * s,
            borderRadius: r * s,
            transform: [{ rotate: `${shape.rotate ?? 0}deg` }, { scaleY: shape.ry / shape.rx }],
          },
        ]}
      />
    );
  }

  const corner = (i: number) => ((Array.isArray(shape.radius) ? shape.radius[i]! : shape.radius) + stroke / 2) * s;
  return (
    <View
      style={[
        shared,
        {
          left: (shape.x - stroke / 2) * s,
          top: (shape.y - stroke / 2) * s,
          width: (shape.width + stroke) * s,
          height: (shape.height + stroke) * s,
          borderTopLeftRadius: corner(0),
          borderTopRightRadius: corner(1),
          borderBottomRightRadius: corner(2),
          borderBottomLeftRadius: corner(3),
          transform: [{ rotate: `${shape.rotate ?? 0}deg` }],
        },
      ]}
    />
  );
});

/** A shape of the flow. Wider than the screen's content is fine: it keeps its size. */
export const ShapeView = memo(function ShapeView({ shape, align, theme }: { shape: ShapeSpec; align: 'flex-start' | 'center' | 'flex-end'; theme: Theme }) {
  const { width, height } = shape;
  const gradient = hasGradient(shape) ? shape.gradient! : null;
  const box: ViewStyle = { width, height, flexShrink: 0, transform: [{ rotate: `${shape.rotate}deg` }] };
  const round = shape.kind === 'ellipse';
  return (
    <View style={{ alignItems: align }} accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
      {shape.kind === 'rectangle' || round ? (
        // One view: a stretched circle would stretch its outline and gradient too.
        <View
          style={[
            box,
            {
              // Older React Natives can't take a percentage. They round the ends instead.
              borderRadius: round ? (canDrawGradients ? '50%' : Math.min(width, height) / 2) : Math.min(shape.radius, width / 2, height / 2),
              backgroundColor: !shape.filled ? undefined : opaque(gradient ? getBackgroundFillFallbackHex(gradient, theme.accent) : shape.color ?? theme.accent),
              borderWidth: Math.min(shape.strokeWidth, width / 2, height / 2),
              borderColor: opaque(shape.strokeColor ?? shape.color ?? theme.accent),
            },
            gradient && canDrawGradients && gradient.kind !== 'solid' ? { backgroundColor: undefined, ...gradientStyle(backgroundFillCss(gradient)) } : null,
          ]}
        />
      ) : (
        <View style={box}>
          {shapePieces(shape).map((piece, i) => (
            <Shape key={i} shape={piece} scale={1} theme={theme} />
          ))}
        </View>
      )}
    </View>
  );
});

const opaque = (hex: string) => (hex.length === 9 ? hex.slice(0, 7) : hex);
