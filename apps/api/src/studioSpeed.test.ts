import { Hono } from 'hono';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { createApiApp } from './app.js';
import { MemoryRateLimiter, RATE_RULES } from './rateLimit.js';
import { registerStudioSpeed } from './studioSpeed.js';

afterEach(() => vi.restoreAllMocks());

describe('POST /v1/studio-speed', () => {
  const send = (app: { request: Hono['request'] }, body: string) => app.request('/v1/studio-speed', { method: 'POST', body });
  const report = { page: 'start', device: 'computer', ttfb: 40, lcp: 900, cls: 0.01 };

  it('works without a key, and logs only the report', async () => {
    const log = vi.spyOn(console, 'log').mockImplementation(() => {});
    const app = createApiApp({ studioApiKey: 'secret', requireAuth: true });
    expect((await send(app, JSON.stringify(report))).status).toBe(204);
    expect(log.mock.calls).toEqual([[{ message: 'Studio speed', ...report }]]);
  });

  it('tells reports of the website apart', async () => {
    const log = vi.spyOn(console, 'log').mockImplementation(() => {});
    const app = createApiApp({ studioApiKey: 'secret', requireAuth: true });
    expect((await send(app, JSON.stringify({ ...report, page: 'post' }))).status).toBe(204);
    expect(log.mock.calls).toEqual([[{ message: 'Website speed', ...report, page: 'post' }]]);
  });

  it('refuses anything else, so nobody can write to the logs', async () => {
    const log = vi.spyOn(console, 'log').mockImplementation(() => {});
    const app = new Hono();
    registerStudioSpeed(app, new MemoryRateLimiter(), () => 'ip');
    const bad = ['', 'null', 'hello', JSON.stringify({ ...report, page: 'hello' }), JSON.stringify({ ...report, email: 'a@example.com' }), JSON.stringify({ ...report, lcp: -1 })];
    for (const body of bad) expect((await send(app, body)).status).toBe(400);
    expect((await send(app, JSON.stringify({ ...report, page: 'x'.repeat(2000) }))).status).toBe(413);
    expect(log).not.toHaveBeenCalled();
  });

  it('limits how often one address can send', async () => {
    vi.spyOn(console, 'log').mockImplementation(() => {});
    const app = new Hono();
    registerStudioSpeed(app, new MemoryRateLimiter(), () => 'ip');
    for (let i = 0; i < RATE_RULES.speed.limit; i += 1) expect((await send(app, JSON.stringify(report))).status).toBe(204);
    expect((await send(app, JSON.stringify(report))).status).toBe(429);
  });
});
