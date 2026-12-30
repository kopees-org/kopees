import { describe, expect, it, vi } from 'vitest';
import { DEMO_FLOW, FlowSchema } from '@kopees/core';
import { askPermission, attempt } from './hostCallbacks.js';
import { upcomingImages } from './images.js';

const image = (name: string, width = 240) => ({ kind: 'image_url' as const, url: `https://x.test/${name}.png`, width });
const screen = (id: string, extra: object = {}) => ({ id, name: id, blocks: [{ id: 's', type: 'media', media: { kind: 'emoji', value: '✨' } }], ...extra });
const flow = FlowSchema.parse({
  ...DEMO_FLOW,
  entryScreenId: 'a',
  screens: [
    screen('a', { next: [{ when: { key: 'goal', op: 'eq', value: 'x' }, target: 'c' }] }),
    screen('b', {
      blocks: [{ id: 'm', type: 'media', media: image('hero', 300) }],
      backgroundMedia: { media: image('back') },
      modes: { light: { backgroundMedia: { media: image('back-light') } } },
    }),
    screen('c', { blocks: [{ id: 'm', type: 'media', media: image('branch') }] }),
    screen('d', { blocks: [{ id: 'm', type: 'media', media: image('far') }] }),
  ],
});
const names = (mode: 'light' | 'dark', id = 'a') => upcomingImages(flow, id, mode).map((u) => u.split('/').pop()!.replace('.png', '')).sort();

describe('upcomingImages', () => {
  it('has every screen that can come next, for the current color mode, one step ahead', () => {
    expect(names('dark')).toEqual(['back', 'branch', 'hero']);
    expect(names('light')).toEqual(['back-light', 'branch', 'hero']);
    expect(names('dark', 'd')).toEqual([]);
    expect(names('dark', 'missing')).toEqual([]);
  });

  it('has the still pictures, and never a video or an animation', () => {
    const video = { ...image('still'), video: { url: 'https://x.test/clip.mp4' } };
    const wave = { kind: 'lottie_url', url: 'https://x.test/wave.json', stillUrl: 'https://x.test/wave.png' };
    const blocks = [video, wave].map((media, i) => ({ id: `m${i}`, type: 'media', media }));
    const next = FlowSchema.parse({ ...DEMO_FLOW, entryScreenId: 'a', screens: [screen('a'), screen('b', { blocks })] });
    expect(upcomingImages(next, 'a', 'dark').sort()).toEqual(['https://x.test/still.png', 'https://x.test/wave.png']);
  });

  it('has the icons that come from an address', () => {
    const blocks = [{ id: 'i', type: 'icon', iconUrl: 'https://x.test/heart.png' }, { id: 'b', type: 'button', label: 'Go', iconUrl: 'https://x.test/star.png', modes: { dark: { iconUrl: null } } }];
    const next = FlowSchema.parse({ ...DEMO_FLOW, entryScreenId: 'a', screens: [screen('a'), screen('b', { blocks })] });
    expect(upcomingImages(next, 'a', 'light').sort()).toEqual(['https://x.test/heart.png', 'https://x.test/star.png']);
    expect(upcomingImages(next, 'a', 'dark')).toEqual(['https://x.test/heart.png']);
  });

  it('asks for the same addresses as the renderer', () => {
    const uris = upcomingImages(flow, 'a', 'dark', 'https://img.test/');
    expect(uris).toContain('https://img.test/_next/image?url=https%3A%2F%2Fx.test%2Fhero.png&w=600&q=80');
    expect(uris).toContain('https://img.test/_next/image?url=https%3A%2F%2Fx.test%2Fback.png&w=1080&q=80');
  });
});

describe('host callbacks', () => {
  it('treats an error or a missing callback as denied', async () => {
    expect(await askPermission(async () => 'granted', 'push')).toBe('granted');
    expect(await askPermission(undefined, 'push')).toBe('denied');
    expect(await askPermission(async () => Promise.reject(new Error('no')), 'push')).toBe('denied');
    expect(await askPermission(() => { throw new Error('no'); }, 'push')).toBe('denied');
  });

  it('ignores errors from optional ones', async () => {
    const late = vi.fn(async () => Promise.reject(new Error('later')));
    expect(() => attempt(() => { throw new Error('now'); })).not.toThrow();
    attempt(late);
    await new Promise((r) => setTimeout(r, 0));
    expect(late).toHaveBeenCalledOnce();
  });
});
