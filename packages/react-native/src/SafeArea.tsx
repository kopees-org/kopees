import React, { useRef, useState } from 'react';
import { Dimensions, Platform, SafeAreaView, StatusBar, TurboModuleRegistry, View, type LayoutChangeEvent, type StyleProp, type ViewStyle } from 'react-native';
import { androidInsets, coversScreen, type ScreenInsets } from './androidInsets.js';

/** `StatusBar.currentHeight` is read once, when the app starts, and can be 0 that early. */
function statusBarNow(): unknown {
  try {
    const bar = TurboModuleRegistry.get('StatusBarManager') as { getConstants?: () => { HEIGHT?: number } } | null;
    return bar?.getConstants?.().HEIGHT;
  } catch {
    return undefined;
  }
}

interface SafeAreaProps {
  style: StyleProp<ViewStyle>;
  /** Android only. */
  insets?: Partial<ScreenInsets>;
  children: React.ReactNode;
}

function AndroidSafeArea({ style, insets, children }: SafeAreaProps) {
  // Android 15 and newer draw apps behind the system bars. The first layout corrects a wrong guess.
  const [covers, setCovers] = useState(Number(Platform.Version) >= 35);
  const last = useRef<{ width: number; covers: boolean } | null>(null);
  const onLayout = ({ nativeEvent: { layout } }: LayoutChangeEvent) => {
    const next = coversScreen(last.current, layout, Dimensions.get('screen').height);
    last.current = { width: layout.width, covers: next };
    setCovers(next);
  };
  const { top, bottom } = androidInsets(insets, covers, [StatusBar.currentHeight, statusBarNow()]);
  return (
    <View style={[style, { paddingTop: top, paddingBottom: bottom }]} onLayout={onLayout}>
      {children}
    </View>
  );
}

/** Keeps the flow clear of the status bar and the bottom bar. React Native's own only works on iOS. */
export function SafeArea(props: SafeAreaProps) {
  return Platform.OS === 'android' ? <AndroidSafeArea {...props} /> : <SafeAreaView style={props.style}>{props.children}</SafeAreaView>;
}
