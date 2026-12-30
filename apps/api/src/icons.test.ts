import { readFile } from 'node:fs/promises';
import { createRequire } from 'node:module';
import { describe, expect, it, vi } from 'vitest';
import { createApiApp } from './app.js';
import { IconPictures } from './icons.js';

const HEART = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M4 12h16"/></svg>';
const renderer = () => readFile(createRequire(import.meta.url).resolve('@resvg/resvg-wasm/index_bg.wasm'));
const SHAPE = '/v1/icons/lucide@1.96.0/line/heart/shape.png';

function appWith(answer: () => Response) {
  const source = vi.fn(async (_url: string | URL | Request) => answer());
  const icons = new IconPictures(renderer, source as unknown as typeof fetch);
  return { app: createApiApp({ studioApiKey: 'test_secret', requireAuth: true, icons }), source };
}
const width = async (res: Response) => new DataView(await res.arrayBuffer()).getUint32(16);

describe('GET /v1/icons', () => {
  it('draws an icon as a PNG that anyone can load and keep', async () => {
    const { app, source } = appWith(() => new Response(HEART));
    const res = await app.request(SHAPE);
    expect(res.status).toBe(200);
    expect(res.headers.get('Content-Type')).toBe('image/png');
    expect(res.headers.get('Cache-Control')).toContain('immutable');
    expect(res.headers.get('Access-Control-Allow-Origin')).toBe('*');
    expect(await width(res)).toBe(192);
    expect(source.mock.calls[0]![0]).toBe('https://cdn.jsdelivr.net/npm/lucide-static@1.96.0/icons/heart.svg');

    await app.request(SHAPE);
    expect(source).toHaveBeenCalledTimes(1);
    const again = await app.request(SHAPE, { headers: { 'If-None-Match': res.headers.get('ETag')! } });
    expect(again.status).toBe(304);
  });

  it('draws a larger picture in a color', async () => {
    const { app } = appWith(() => new Response(HEART));
    expect(await width(await app.request(SHAPE.replace('shape', '22C55E')))).toBe(512);
  });

  it('answers 404 for what is not an icon, without asking anyone', async () => {
    const { app, source } = appWith(() => new Response(HEART));
    for (const path of ['/v1/icons/other@1.0.0/line/heart/shape.png', '/v1/icons/lucide@1.96.0/line/heart/blue.png', '/v1/icons/']) expect((await app.request(path)).status).toBe(404);
    expect(source).not.toHaveBeenCalled();
    expect((await createApiApp({ studioApiKey: 'test_secret' }).request(SHAPE)).status).toBe(404);
  });

  it('keeps no failure for long', async () => {
    const missing = await appWith(() => new Response('', { status: 404 })).app.request(SHAPE);
    expect(missing.status).toBe(404);
    const log = vi.spyOn(console, 'error').mockImplementation(() => {});
    const down = await appWith(() => new Response('', { status: 503 })).app.request(SHAPE);
    log.mockRestore();
    expect(down.status).toBe(502);
    expect(down.headers.get('Cache-Control')).toBe('no-store');
  });
});
