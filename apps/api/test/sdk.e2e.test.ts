/**
 * End to end: the real SDK client (packages/react-native/src/client.ts) against the real
 * API, with a publishable key, until Studio's live SDK status shows a healthy install.
 *
 * Lives outside src/ because it imports the SDK's source across packages; Vitest runs it,
 * and the SDK and API each typecheck their own side.
 */
import { afterEach, describe, expect, it, vi } from 'vitest';
import { DEMO_FLOW } from '@kopees/core';
import { KopeesClient, SDK_VERSION } from '../../../packages/react-native/src/client.js';
import { createApiApp } from '../src/app.js';
import { InMemoryKeyStore } from '../src/keys.js';
import { InMemoryFlowRepository } from '../src/store.js';
import { inMemoryWorkspaceRepo } from '../src/tenancy.js';

afterEach(() => vi.unstubAllGlobals());

describe('SDK → API → Studio live status', () => {
  it('a new workspace sees its app go live with flow and analytics checks passing', async () => {
    const keys = new InMemoryKeyStore();
    const app = createApiApp({
      repo: new InMemoryFlowRepository(),
      openWorkspaceRepo: inMemoryWorkspaceRepo,
      keys,
      studioApiKey: 'legacy',
      requireAuth: true,
    });
    const ws = await keys.createWorkspace('Acme', 'test');
    const secret = (await keys.createKey(ws.id, 'secret', null, 'test')).key;
    const publishable = (await keys.createKey(ws.id, 'publishable', null, 'test')).key;

    await app.request(`/v1/studio/placements/${DEMO_FLOW.placement}/publish`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'X-API-Key': secret },
      body: JSON.stringify(DEMO_FLOW),
    });

    // Route the SDK's fetch() into the Hono app.
    vi.stubGlobal('fetch', (url: string, init?: RequestInit) => app.request(url.replace('https://api.test', ''), init));

    const client = new KopeesClient({
      baseUrl: 'https://api.test',
      userId: 'device-1',
      publishableKey: publishable,
      platform: 'android 35',
      appVersion: '1.4.0',
    });
    const loaded = await client.loadFlow(DEMO_FLOW.placement, { ...DEMO_FLOW, version: 0 });
    expect(loaded.source).toBe('network');
    client.track({ event: 'flow_completed', flowId: DEMO_FLOW.id, variantId: DEMO_FLOW.variantId, placement: DEMO_FLOW.placement });

    let installs: Array<{ sdk: string; platform: string; appVersion: string; health: string; checks: Array<{ state: string }> }> = [];
    for (let i = 0; i < 50; i++) {
      const res = await app.request('/v1/studio/sdk-status', { headers: { 'X-API-Key': secret } });
      installs = ((await res.json()) as { installs: typeof installs }).installs;
      if (installs[0]?.checks.every((c) => c.state === 'pass')) break;
      await new Promise((r) => setTimeout(r, 10));
    }
    expect(installs).toHaveLength(1);
    expect(installs[0]).toMatchObject({ sdk: `react-native/${SDK_VERSION}`, platform: 'android', appVersion: '1.4.0', health: 'healthy' });
    expect(installs[0]?.checks.map((c) => c.state)).toEqual(['pass', 'pass', 'pass', 'pass']);
  });
});
