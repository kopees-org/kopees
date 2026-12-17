import React from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import type { CustomScreenProps } from '@kopees/react-native';
import { colors, radius } from './theme';

/**
 * Example host-app component for the SDK's `custom` block.
 * In Studio, add a Custom element with componentName "NativePromo" to render this on device.
 */
export function NativePromo({ props, onNext, onSetAnswer }: CustomScreenProps) {
  const title = typeof props?.title === 'string' ? props.title : 'Rendered by the host app';
  return (
    <View style={styles.card}>
      <Text style={styles.eyebrow}>CUSTOM NATIVE COMPONENT</Text>
      <Text style={styles.title}>{title}</Text>
      <Text style={styles.body}>
        This block is a React component registered through the customScreens prop. The flow JSON only references it by name.
      </Text>
      <Pressable
        accessibilityRole="button"
        style={styles.button}
        onPress={() => {
          onSetAnswer('native_promo_seen', true);
          onNext();
        }}
      >
        <Text style={styles.buttonText}>Continue</Text>
      </Pressable>
    </View>
  );
}

export const customScreens = { NativePromo };

const styles = StyleSheet.create({
  card: { backgroundColor: colors.surface2, borderRadius: radius.xl, padding: 20, gap: 10 },
  eyebrow: { color: colors.accent, fontSize: 11, fontWeight: '600', letterSpacing: 1 },
  title: { color: colors.ink, fontSize: 22, fontWeight: '600', letterSpacing: -0.6 },
  body: { color: colors.inkMuted, fontSize: 14, lineHeight: 19 },
  button: { backgroundColor: colors.ink, borderRadius: radius.pill, paddingVertical: 12, alignItems: 'center', marginTop: 6 },
  buttonText: { color: '#000', fontSize: 14, fontWeight: '600' },
});
