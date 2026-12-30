import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { DeviceMenu } from './DeviceMenu';
import { DEFAULT_DEVICE_BY_PLATFORM, DEVICE_PRESETS, getDevicePreset } from './devices';

describe('phone models', () => {
  it('keeps the ids that links in use have', () => {
    const ids = DEVICE_PRESETS.map((d) => d.id);
    expect(new Set(ids).size).toBe(ids.length);
    for (const id of ['iphone-se', 'iphone-16', 'iphone-16-pro-max', 'pixel-9', 'galaxy-s24']) expect(ids).toContain(id);
  });

  it('starts each platform on one of its own phones', () => {
    for (const platform of ['ios', 'android'] as const) expect(getDevicePreset(DEFAULT_DEVICE_BY_PLATFORM[platform]).platform).toBe(platform);
  });

  it('leaves room for the camera and the corners', () => {
    for (const d of DEVICE_PRESETS) {
      expect(d.top, d.id).toBeGreaterThanOrEqual({ none: 20, island: 48, notch: 33, hole: 20, drop: 26 }[d.cutout]);
      expect(d.height / d.width, d.id).toBeGreaterThan(1.7);
    }
  });

  it('lists only the phones of one platform, under headings, with the current one checked', () => {
    const html = renderToStaticMarkup(<DeviceMenu device={getDevicePreset('galaxy-s26')} onPick={() => {}} />);
    expect(html.match(/role="menuitemradio"/g)).toHaveLength(DEVICE_PRESETS.filter((d) => d.platform === 'android').length);
    expect(html).not.toContain('iPhone');
    expect(html.match(/aria-checked="true"/g)).toHaveLength(1);
    for (const maker of ['Google', 'Samsung', 'Xiaomi']) expect(html).toContain(`aria-label="${maker}"`);
  });
});
