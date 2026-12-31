import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { BlockSchema, DEMO_FLOW, FlowSchema } from '@kopees/core';
import { apiFetch } from './apiConfig';
import { addBrandAsset, brandBackground, brandBlock, canPlace, guessRole, listBrandAssets, setAssets, withOpeningSound, type BrandAsset } from './brandAssets';
import { withFonts } from './flowFonts';
import { AssetsPanel } from './shell/AssetsPanel';

vi.mock('./apiConfig', () => ({ API_BASE: '', PUBLIC_API_URL: 'https://api.example.com', apiFetch: vi.fn() }));
const fetchMock = vi.mocked(apiFetch);
afterEach(() => fetchMock.mockReset());

const asset = (over: Partial<BrandAsset> = {}): BrandAsset => ({ file: 'a.webp', path: '/v1/files/w/a.webp', role: 'logo', name: 'Farlight', note: '', width: 800, height: 400, ...over });

describe('brand assets', () => {
  it('guesses what a file is from its name', () => {
    const guesses = Object.fromEntries(
      ['Farlight-Logo.svg', 'logo_white.png', 'logo-on-dark.png', 'favicon.ico', 'AppIcon-1024.png', 'site.ico', 'icon-heart.svg', 'IMG_2041.jpg'].map((n) => [n, guessRole(n)]),
    );
    expect(guesses).toEqual({
      'Farlight-Logo.svg': 'logo',
      'logo_white.png': 'logo_dark',
      'logo-on-dark.png': 'logo_dark',
      'favicon.ico': 'app_icon',
      'AppIcon-1024.png': 'app_icon',
      'site.ico': 'app_icon',
      'icon-heart.svg': 'icon',
      'IMG_2041.jpg': 'image',
    });
  });

  it('adds a picture to a screen in its own shape, as the format allows', () => {
    const block = BlockSchema.parse(brandBlock(asset()));
    expect(block).toMatchObject({ type: 'media', media: { url: 'https://api.example.com/v1/files/w/a.webp', alt: 'Farlight', width: 160, height: 80, fit: 'contain' } });
    // A picture that doesn't say its size still fits the format.
    BlockSchema.parse(brandBlock(asset({ width: null, height: null, role: 'icon' })));
  });

  it('puts a picture behind a screen and keeps the shade it had', () => {
    const [first, ...others] = DEMO_FLOW.screens;
    const backgroundMedia = brandBackground(asset(), { ...brandBackground(asset(), undefined), overlayOpacity: 70 });
    expect(backgroundMedia.overlayOpacity).toBe(70);
    FlowSchema.parse({ ...DEMO_FLOW, screens: [{ ...first!, backgroundMedia }, ...others] });
  });

  it('keeps the name and note of a picture that was already there', async () => {
    const file = new File(['{}'], 'other name.json', { type: 'application/json' });
    fetchMock.mockResolvedValueOnce(Response.json({ file: { file: 'a.webp', path: '/p' } }, { status: 201 }));
    fetchMock.mockResolvedValueOnce(Response.json({ asset: asset() }));
    await addBrandAsset(file, [asset({ note: 'Welcome only' })]);
    expect(fetchMock.mock.calls[1]![0]).toBe('/v1/brand/a.webp');
    expect(JSON.parse(fetchMock.mock.calls[1]![1]!.body as string)).toEqual({ role: 'logo', name: 'Farlight', note: 'Welcome only' });
  });

  it('adds a video with its still picture, and an animation of any size', () => {
    const [folder, still] = ['https://api.example.com/v1/files/w', { still: 's.webp' }];
    const video = asset({ file: 'b.mp4', path: '/v1/files/w/b.mp4', role: 'video', details: still });
    expect(BlockSchema.parse(brandBlock(video))).toMatchObject({ media: { url: `${folder}/s.webp`, video: { url: `${folder}/b.mp4`, loop: true } } });
    // Phones show the still picture first, so a video can't do without.
    expect(canPlace({ ...video, details: {} })).toBe(false);
    const animation = asset({ file: 'c.json', path: '/v1/files/w/c.json', role: 'animation', width: 100, height: 900, details: still });
    expect(BlockSchema.parse(brandBlock(animation))).toMatchObject({ media: { kind: 'lottie_url', url: `${folder}/c.json`, stillUrl: `${folder}/s.webp`, height: 280 } });
    BlockSchema.parse(brandBlock({ ...animation, width: null, height: null, details: {} }));
  });

  it('plays one sound when a screen opens, and keeps what else happens then', () => {
    const [first, ...others] = DEMO_FLOW.screens;
    const sound = (file: string) => asset({ file, path: `/${file}`, role: 'sound' });
    const moves = { id: 'x', on: 'open', steps: [{ kind: 'cta', scale: 1.1 }], then: 'none' };
    const screen = withOpeningSound(withOpeningSound({ ...first!, interactions: [moves] } as unknown as typeof first & {}, sound('a.mp3')), sound('b.mp3'));
    expect(FlowSchema.parse({ ...DEMO_FLOW, screens: [screen, ...others] }).screens[0]!.interactions).toMatchObject([{ id: 'x' }, { on: 'open', sound: { source: 'https://api.example.com/b.mp3' } }]);
  });

  it('gives a flow the files of the team’s own font once it’s used', () => {
    const font = (weight: number) => asset({ file: `${weight}.ttf`, path: `/${weight}.ttf`, role: 'font', details: { font: { family: 'Acme Sans', weight, italic: false } } });
    setAssets([font(400), font(700)]);
    expect(withFonts(DEMO_FLOW)).toBe(DEMO_FLOW);
    const flow = withFonts({ ...DEMO_FLOW, theme: { ...DEMO_FLOW.theme, bodyFont: 'Acme Sans' } });
    expect(flow.fonts?.map((f) => f.url)).toEqual(['https://api.example.com/400.ttf', 'https://api.example.com/700.ttf']);
    setAssets(null);
  });

  it('stays away on a server without them, and the rest of the tab still shows', async () => {
    fetchMock.mockResolvedValueOnce(new Response('{}', { status: 501 }));
    expect(await listBrandAssets()).toBeNull();
    const nothing = () => {};
    const html = renderToStaticMarkup(
      <AssetsPanel flow={DEMO_FLOW} colorMode="dark" query="" onSelectMedia={nothing} onCopyColor={nothing} onAddBrandAsset={nothing} onBrandBackground={nothing} onOpeningSound={nothing} onUseFont={nothing} />,
    );
    expect(html).not.toContain('brand-section');
    expect(html).toContain('assets-media-title');
  });
});
