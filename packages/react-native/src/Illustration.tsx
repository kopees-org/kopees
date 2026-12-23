import React from 'react';
import { StyleSheet, View, useWindowDimensions } from 'react-native';
import {
  ILLUSTRATION_HEIGHT,
  ILLUSTRATION_SHAPES,
  ILLUSTRATION_WIDTH,
  type IllustrationName,
  type Theme,
} from '@kopees/core';
import { Shape } from './Shape.js';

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

const styles = StyleSheet.create({ box: { alignSelf: 'center', overflow: 'hidden' } });
