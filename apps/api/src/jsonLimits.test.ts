import { describe, expect, it } from 'vitest';
import { DEMO_FLOW } from '@kopees/core';
import { createApiApp } from './app.js';
import { MAX_LIST_ENTRIES, hasTooManyEntries } from './jsonLimits.js';

const KEY = 'test_secret';
const send = (path: string, body: unknown) =>
  createApiApp({ studioApiKey: KEY }).request(path, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'X-API-Key': KEY },
    body: JSON.stringify(body),
  });
const publish = (flow: unknown) => send('/v1/studio/placements/main_onboarding/publish', flow);

describe('Limits on lists in a request', () => {
  it('adds up lists at any depth', () => {
    expect(hasTooManyEntries({ a: [1, 2], b: { c: [3] } }, 3)).toBe(false);
    expect(hasTooManyEntries({ a: [1, 2], b: { c: [3, [4]] } }, 3)).toBe(true);
    for (const plain of [null, 'text', 5, {}]) expect(hasTooManyEntries(plain, 0)).toBe(false);
  });

  it('answers a junk batch of events with one short error', async () => {
    const res = await send('/v1/events', { events: Array(80_000).fill({}) });
    expect(res.status).toBe(400);
    expect((await res.text()).length).toBeLessThan(200);
  });

  it('refuses a flow with an absurd number of entries, and lets other large bodies through to validation', async () => {
    expect((await publish({ ...DEMO_FLOW, screens: Array(MAX_LIST_ENTRIES + 1).fill(0) })).status).toBe(413);
    const screens = Array.from({ length: 60 }, (_, i) => DEMO_FLOW.screens.map((s) => ({ ...s, id: `${s.id}_${i}` }))).flat();
    expect(JSON.stringify(screens).length).toBeGreaterThan(MAX_LIST_ENTRIES * 2);
    const res = await publish({ ...DEMO_FLOW, screens });
    expect([res.status, await res.text()]).toEqual([400, expect.stringContaining('at most 30')]);
  });

  it('leaves the body readable for MCP', async () => {
    const call = { jsonrpc: '2.0', id: 1, method: 'initialize', params: { protocolVersion: '2025-06-18', capabilities: {}, clientInfo: { name: 'x'.repeat(50_000), version: '1' } } };
    const res = await createApiApp({ studioApiKey: KEY }).request('/mcp', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Accept: 'application/json, text/event-stream', 'X-API-Key': KEY },
      body: JSON.stringify(call),
    });
    expect(res.status).toBe(200);
    expect(await res.text()).toContain('serverInfo');
  });
});
