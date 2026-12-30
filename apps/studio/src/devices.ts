export type PreviewPlatform = 'ios' | 'android';

/** The part of the screen the camera takes: a floating pill, a wide notch, a round hole or a small drop. */
export type Cutout = 'none' | 'island' | 'notch' | 'hole' | 'drop';

export interface DevicePreset {
  id: string;
  label: string;
  /** Its heading in the menu. */
  group: string;
  platform: PreviewPlatform;
  /** The screen in points on iPhone and in dp on Android, as apps see it. */
  width: number;
  height: number;
  screenRadius: number;
  cutout: Cutout;
  /** What the phone keeps free above (status bar) and below (home bar). */
  top: number;
  bottom: number;
}

type Shape = Pick<DevicePreset, 'platform' | 'screenRadius' | 'cutout' | 'top' | 'bottom'>;

// Sizes and corners come from the simulators in Xcode and the device list in the Android SDK.
const ISLAND: Shape = { platform: 'ios', screenRadius: 62, cutout: 'island', top: 62, bottom: 34 };
const OLDER_ISLAND: Shape = { ...ISLAND, screenRadius: 55, top: 59 };
const NOTCH: Shape = { platform: 'ios', screenRadius: 47, cutout: 'notch', top: 47, bottom: 34 };
// Makers don't list the corners, the hole or the bars of Android phones, so those are close, not exact.
const PIXEL: Shape = { platform: 'android', screenRadius: 40, cutout: 'hole', top: 52, bottom: 24 };
const GALAXY: Shape = { platform: 'android', screenRadius: 32, cutout: 'hole', top: 36, bottom: 24 };

const phone = (id: string, label: string, group: string, width: number, height: number, shape: Shape, own?: Partial<Shape>): DevicePreset => ({
  id, label, group, width, height, ...shape, ...own,
});

export const DEVICE_PRESETS: DevicePreset[] = [
  phone('iphone-18-pro', 'iPhone 18 Pro', 'Newest', 402, 874, ISLAND),
  phone('iphone-18-pro-max', 'iPhone 18 Pro Max', 'Newest', 440, 956, ISLAND),
  phone('iphone-air', 'iPhone Air', 'Newest', 420, 912, ISLAND, { top: 68 }),
  phone('iphone-17', 'iPhone 17', 'Newest', 402, 874, ISLAND),
  phone('iphone-17e', 'iPhone 17e', 'Newest', 390, 844, NOTCH),
  phone('iphone-17-pro', 'iPhone 17 Pro', 'Earlier', 402, 874, ISLAND),
  phone('iphone-17-pro-max', 'iPhone 17 Pro Max', 'Earlier', 440, 956, ISLAND),
  phone('iphone-16-pro', 'iPhone 16 Pro', 'Earlier', 402, 874, ISLAND),
  phone('iphone-16-pro-max', 'iPhone 16 Pro Max', 'Earlier', 440, 956, ISLAND),
  phone('iphone-16', 'iPhone 16', 'Earlier', 393, 852, OLDER_ISLAND),
  phone('iphone-16-plus', 'iPhone 16 Plus', 'Earlier', 430, 932, OLDER_ISLAND),
  phone('iphone-15', 'iPhone 15', 'Earlier', 393, 852, OLDER_ISLAND),
  phone('iphone-14', 'iPhone 14', 'Earlier', 390, 844, NOTCH),
  phone('iphone-13-mini', 'iPhone 13 mini', 'Small screens', 375, 812, NOTCH, { screenRadius: 44, top: 50 }),
  phone('iphone-se', 'iPhone SE', 'Small screens', 375, 667, { platform: 'ios', screenRadius: 0, cutout: 'none', top: 20, bottom: 0 }),
  phone('pixel-11', 'Pixel 11', 'Google', 412, 924, PIXEL),
  phone('pixel-11-pro', 'Pixel 11 Pro', 'Google', 427, 952, PIXEL),
  phone('pixel-11-pro-xl', 'Pixel 11 Pro XL', 'Google', 448, 997, PIXEL),
  phone('pixel-10', 'Pixel 10', 'Google', 412, 924, PIXEL),
  phone('pixel-9', 'Pixel 9', 'Google', 412, 924, PIXEL),
  phone('galaxy-s26', 'Galaxy S26', 'Samsung', 360, 780, GALAXY),
  phone('galaxy-s26-plus', 'Galaxy S26+', 'Samsung', 384, 832, GALAXY),
  phone('galaxy-s26-ultra', 'Galaxy S26 Ultra', 'Samsung', 384, 832, GALAXY, { screenRadius: 24 }),
  phone('galaxy-s24', 'Galaxy S24 Ultra', 'Samsung', 384, 832, GALAXY, { screenRadius: 6 }),
  phone('galaxy-a17', 'Galaxy A17', 'Samsung', 384, 832, GALAXY, { screenRadius: 26, cutout: 'drop' }),
  phone('redmi-note-15', 'Redmi Note 15', 'Xiaomi', 393, 870, GALAXY),
];

export const DEFAULT_DEVICE_BY_PLATFORM: Record<PreviewPlatform, string> = {
  ios: 'iphone-17',
  android: 'pixel-11',
};

export function getDevicePreset(id: string): DevicePreset {
  return DEVICE_PRESETS.find((d) => d.id === id) ?? DEVICE_PRESETS.find((d) => d.id === DEFAULT_DEVICE_BY_PLATFORM.ios)!;
}
