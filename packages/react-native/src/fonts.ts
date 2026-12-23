import { Platform, type TextStyle } from 'react-native';
import type { FontStyle } from '@kopees/core';

const IOS: Record<FontStyle, TextStyle> = {
  system: {},
  rounded: { fontFamily: 'ui-rounded' },
  serif: { fontFamily: 'ui-serif' },
  condensed: { fontFamily: 'Avenir Next Condensed' },
  mono: { fontFamily: 'ui-monospace' },
};

const ANDROID: Record<FontStyle, TextStyle> = {
  system: {},
  // Android has no rounded letters of its own.
  rounded: { fontFamily: 'sans-serif-medium' },
  serif: { fontFamily: 'serif' },
  condensed: { fontFamily: 'sans-serif-condensed' },
  mono: { fontFamily: 'monospace' },
};

/** The phone's own letters for a style, so there's no font to load. */
export const fontOf = (style: FontStyle | undefined): TextStyle => (Platform.OS === 'ios' ? IOS : ANDROID)[style ?? 'system'];
