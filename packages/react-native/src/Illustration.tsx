import React from 'react';
import { StyleSheet, View, useWindowDimensions, type ViewStyle } from 'react-native';
import {
  ILLUSTRATION_HEIGHT,
  ILLUSTRATION_SHAPES,
  ILLUSTRATION_WIDTH,
  darkerAccent,
  type IllustrationName,
  type IllustrationShape,
  type Theme,
} from '@kopees/core';

/**
 * A CSS gradient, for React Native 0.76 or later with the New Architecture. Others ignore it, so
 * always set a `backgroundColor` too.
 */
export const gradientStyle = (css: string): ViewStyle => ({ experimental_backgroundImage: css }) as ViewStyle;

/** Space the SDK keeps at the sides of a screen. */
const SCREEN_PADDING = 44;

export function Illustration({ name, height, theme }: { name: IllustrationName; height: number; theme: Theme }) {
  const { width: windowWidth } = useWindowDimensions();
  const scale = Math.min(height / ILLUSTRATION_HEIGHT, (windowWidth - SCREEN_PADDING) / ILLUSTRATION_WIDTH);
  return (
    <View
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
      pointerEvents="none"
      style={[styles.box, { width: ILLUSTRATION_WIDTH * scale, height: ILLUSTRATION_HEIGHT * scale, borderRadius: 20 * scale }]}
    >
      {ILLUSTRATION_SHAPES[name].map((shape, i) => (
        <Shape key={i} shape={shape} scale={scale} theme={theme} />
      ))}
    </View>
  );
}

function Shape({ shape, scale: s, theme }: { shape: IllustrationShape; scale: number; theme: Theme }) {
  const color = (c: string | undefined) => (c === 'primary' ? theme.primary : c === 'accent' || c === 'blend' ? theme.accent : c);

  if (shape.kind === 'line') {
    const w = shape.width * s;
    // One group with the opacity, so the places where two pieces meet don't look darker.
    return (
      <View needsOffscreenAlphaCompositing style={[StyleSheet.absoluteFill, { opacity: shape.opacity ?? 1 }]}>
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
            transform: [{ scaleY: shape.ry / shape.rx }],
          },
        ]}
      />
    );
  }

  return (
    <View
      style={[
        shared,
        {
          left: (shape.x - stroke / 2) * s,
          top: (shape.y - stroke / 2) * s,
          width: (shape.width + stroke) * s,
          height: (shape.height + stroke) * s,
          borderRadius: (shape.radius + stroke / 2) * s,
          transform: [{ rotate: `${shape.rotate ?? 0}deg` }],
        },
      ]}
    />
  );
}

const styles = StyleSheet.create({ box: { alignSelf: 'center', overflow: 'hidden' } });
