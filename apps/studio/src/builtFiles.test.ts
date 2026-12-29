import { describe, expect, it } from 'vitest';
import worker, { builtFile } from '../worker/assets';
import landing from '../worker/landing';

const forAYear = 'public, max-age=31536000, immutable';
const ask = new Request('https://app.example.com/assets/index-abc.css');
const answers = (status: number, type: string) => ({
  fetch: async () => new Response(status === 304 ? null : 'x', { status, headers: { 'Content-Type': type, 'Cache-Control': forAYear } }),
});

describe('built files', () => {
  it.each([[200, 'text/css'], [206, 'font/woff2'], [304, 'text/css']])('passes a file on (%i, %s)', async (status, type) => {
    const response = await builtFile(ask, answers(status, type));
    expect([response.status, response.headers.get('Cache-Control')]).toEqual([status, forAYear]);
  });

  it.each([[200, 'text/html; charset=utf-8', 404], [404, 'text/plain', 404], [500, 'text/plain', 500]])('keeps nothing of a missing file (%i, %s)', async (status, type, expected) => {
    const ASSETS = answers(status, type);
    for (const response of [await worker.fetch(ask, { ASSETS }), await landing.fetch(ask, { ASSETS, SITE: answers(200, 'text/css') })]) {
      expect([response.status, response.headers.get('Cache-Control')]).toEqual([expected, 'no-store']);
    }
  });

  it('leaves pages alone', async () => {
    const response = await worker.fetch(new Request('https://app.example.com/signin'), { ASSETS: answers(200, 'text/html') });
    expect(response.status).toBe(200);
  });
});
