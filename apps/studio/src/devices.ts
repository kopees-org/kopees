export type PreviewPlatform = 'ios' | 'android';

export interface DevicePreset {
  id: string;
  label: string;
  platform: PreviewPlatform;
  width: number;
  height: number;
  bezelRadius: number;
  screenRadius: number;
  notchStyle: 'island' | 'bezel' | 'punchhole';
}

export const DEVICE_PRESETS: DevicePreset[] = [
  {
    id: 'iphone-se',
    label: 'iPhone SE',
    platform: 'ios',
    width: 375,
    height: 667,
    bezelRadius: 38,
    screenRadius: 24,
    notchStyle: 'bezel',
  },
  {
    id: 'iphone-16',
    label: 'iPhone 16',
    platform: 'ios',
    width: 393,
    height: 852,
    bezelRadius: 52,
    screenRadius: 42,
    notchStyle: 'island',
  },
  {
    id: 'iphone-16-pro-max',
    label: 'iPhone 16 Pro Max',
    platform: 'ios',
    width: 440,
    height: 956,
    bezelRadius: 56,
    screenRadius: 46,
    notchStyle: 'island',
  },
  {
    id: 'pixel-9',
    label: 'Pixel 9',
    platform: 'android',
    width: 412,
    height: 915,
    bezelRadius: 44,
    screenRadius: 34,
    notchStyle: 'punchhole',
  },
  {
    id: 'galaxy-s24',
    label: 'Galaxy S24 Ultra',
    platform: 'android',
    width: 412,
    height: 915,
    bezelRadius: 18,
    screenRadius: 12,
    notchStyle: 'punchhole',
  },
];

export const DEFAULT_DEVICE_BY_PLATFORM: Record<PreviewPlatform, string> = {
  ios: 'iphone-16',
  android: 'pixel-9',
};

export function getDevicePreset(id: string): DevicePreset {
  return DEVICE_PRESETS.find((d) => d.id === id) ?? DEVICE_PRESETS[1]!;
}
