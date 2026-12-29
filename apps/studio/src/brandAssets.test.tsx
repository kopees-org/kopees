import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { BlockSchema, DEMO_FLOW, FlowSchema } from '@kopees/core';
import { apiFetch } from './apiConfig';
import { addBrandAsset, brandBackground, brandBlock, guessRole, listBrandAssets, type BrandAsset } from './brandAssets';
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
    await addBrandAsset(file, 'logo_dark', [asset({ note: 'Welcome only' })]);
    expect(fetchMock.mock.calls[1]![0]).toBe('/v1/brand/a.webp');
    expect(JSON.parse(fetchMock.mock.calls[1]![1]!.body as string)).toEqual({ role: 'logo_dark', name: 'Farlight', note: 'Welcome only' });
  });

  it('stays away on a server without them, and the rest of the tab still shows', async () => {
    fetchMock.mockResolvedValueOnce(new Response('{}', { status: 501 }));
    expect(await listBrandAssets()).toBeNull();
    const nothing = () => {};
    const html = renderToStaticMarkup(
      <AssetsPanel flow={DEMO_FLOW} colorMode="dark" query="" onSelectMedia={nothing} onCopyColor={nothing} onAddBrandAsset={nothing} onBrandBackground={nothing} />,
    );
    expect(html).not.toContain('brand-section');
    expect(html).toContain('assets-media-title');
  });
});
