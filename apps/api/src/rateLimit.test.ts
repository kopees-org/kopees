import { describe, expect, it } from 'vitest';
import { DEMO_FLOW, type AnalyticsEvent } from '@kopees/core';
import { createApiApp } from './app.js';
import { InMemoryAuthStore } from './auth.js';
import { InMemoryKeyStore } from './keys.js';
import { MemoryRateLimiter, RATE_RULES, networkOf } from './rateLimit.js';
import { InMemoryFlowRepository } from './store.js';

describe('networkOf', () => {
  it('counts one IPv6 network as one', () => {
    for (const ip of ['2001:db8:1:2::1', '2001:0db8:0001:0002:aaaa:bbbb:cccc:dddd']) expect(networkOf(ip)).toBe('2001:db8:1:2');
    expect(networkOf('2001:db8::1')).toBe('2001:db8:0:0');
    for (const ip of ['10.0.0.1', '::ffff:10.0.0.1', 'unknown']) expect(networkOf(ip)).toBe(ip);
  });
});

describe('MemoryRateLimiter', () => {
  it('allows the limit per window, then asks to wait until the window ends', () => {
    const limiter = new MemoryRateLimiter();
    const rule = { name: 't', limit: 3, windowSeconds: 60 };
    const t0 = 1_000_000;
    expect([1, 2, 3].map(() => limiter.hit('ip1', rule, t0))).toEqual([0, 0, 0]);
    expect(limiter.hit('ip1', rule, t0 + 15_000)).toBe(45);
    expect(limiter.hit('ip2', rule, t0 + 15_000)).toBe(0); // other keys are independent
    expect(limiter.hit('ip1', rule, t0 + 60_000)).toBe(0); // new window
  });
});

const event = (): AnalyticsEvent => ({
  flowId: DEMO_FLOW.id,
  variantId: DEMO_FLOW.variantId,
  placement: DEMO_FLOW.placement,
  event: 'screen_viewed',
  userId: 'u1',
  timestamp: Date.now(),
});

describe('API rate limits', () => {
  const keys = new InMemoryKeyStore();
  const makeApp = () =>
    createApiApp({
      repo: new InMemoryFlowRepository(),
      keys,
      studioApiKey: 'legacy',
      auth: {
        store: new InMemoryAuthStore((n) => keys.createWorkspace(n)),
        providers: { github: { clientId: 'id', clientSecret: 'secret' } },
        baseUrl: 'http://api.test',
        studioUrl: 'http://studio.test',
      },
    });

  it('limits sign-in attempts per IP', async () => {
    const app = makeApp();
    const start = (ip: string) => app.request('/v1/auth/github/start', { headers: { 'CF-Connecting-IP': ip } });
    for (let i = 0; i < RATE_RULES.auth.limit; i++) expect((await start('1.1.1.1')).status).toBe(302);
    const blocked = await start('1.1.1.1');
    expect(blocked.status).toBe(429);
    expect(Number(blocked.headers.get('Retry-After'))).toBeGreaterThan(0);
    expect((await start('2.2.2.2')).status).toBe(302);
    // Reading the session isn't limited.
    expect((await app.request('/v1/auth/me', { headers: { 'CF-Connecting-IP': '1.1.1.1' } })).status).toBe(401);
  });

  it('limits analytics batches per IP', async () => {
    const app = makeApp();
    const send = () =>
      app.request('/v1/events', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'CF-Connecting-IP': '3.3.3.3' },
        body: JSON.stringify({ events: [event()] }),
      });
    for (let i = 0; i < RATE_RULES.events.limit; i++) expect((await send()).status).toBe(202);
    expect((await send()).status).toBe(429);
    // Flow delivery is never limited here (it's cached at the edge).
    expect((await app.request(`/v1/flows/${DEMO_FLOW.placement}`, { headers: { 'CF-Connecting-IP': '3.3.3.3' } })).status).toBe(200);
  });

  it('limits publishing and key creation per caller', async () => {
    const app = makeApp();
    const publish = () =>
      app.request(`/v1/studio/placements/${DEMO_FLOW.placement}/publish`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'X-API-Key': 'legacy' },
        body: JSON.stringify(DEMO_FLOW),
      });
    for (let i = 0; i < RATE_RULES.publish.limit; i++) expect((await publish()).status).toBe(200);
    expect((await publish()).status).toBe(429);

    const createKey = () =>
      app.request('/v1/keys', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'X-API-Key': 'legacy' },
        body: JSON.stringify({ kind: 'publishable' }),
      });
    for (let i = 0; i < RATE_RULES.keys.limit; i++) expect((await createKey()).status).toBe(201);
    expect((await createKey()).status).toBe(429);
    expect((await app.request('/v1/keys', { headers: { 'X-API-Key': 'legacy' } })).status).toBe(200); // listing isn't limited
  });

  it('rejects oversized analytics batches', async () => {
    const app = makeApp();
    const res = await app.request('/v1/events', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'Content-Length': String(300 * 1024) },
      body: 'x'.repeat(300 * 1024),
    });
    expect(res.status).toBe(413);
  });
});
