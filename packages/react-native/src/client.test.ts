import { readFileSync } from 'node:fs';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { DEMO_FLOW } from '@kopees/core';
import { KopeesClient, SDK_VERSION, verifyKopeesSetup } from './client.js';

function stubFetch(handler: (url: string, init: RequestInit) => Response | Promise<Response>) {
  const calls: Array<{ url: string; headers: Record<string, string> }> = [];
  vi.stubGlobal('fetch', async (url: string, init: RequestInit = {}) => {
    calls.push({ url, headers: { ...(init.headers as Record<string, string>) } });
    return handler(url, init);
  });
  return calls;
}

const flowResponse = () =>
  new Response(JSON.stringify({ flow: DEMO_FLOW }), {
    status: 200,
    headers: { 'Content-Type': 'application/json', ETag: 'W/"x"' },
  });

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe('KopeesClient', () => {
  it('reports the version from package.json (scripts/sync-sdk-version.mjs keeps them equal)', () => {
    const pkg = JSON.parse(readFileSync(new URL('../package.json', import.meta.url), 'utf8')) as { version: string };
    expect(SDK_VERSION).toBe(pkg.version);
  });

  it('identifies itself and sends the publishable key on flow and event requests', async () => {
    const calls = stubFetch((url) => (url.includes('/v1/events') ? new Response(null, { status: 202 }) : flowResponse()));
    const client = new KopeesClient({
      baseUrl: 'https://api.example.com/',
      userId: 'u1',
      publishableKey: 'kp_pub_test',
      platform: 'ios 18.2',
      appVersion: '2.0.0',
    });
    const result = await client.loadFlow('main_onboarding', DEMO_FLOW);
    expect(result.source).toBe('network');
    expect(result.diagnostics?.status).toBe(200);

    client.track({ event: 'flow_completed', flowId: DEMO_FLOW.id, variantId: DEMO_FLOW.variantId, placement: 'main_onboarding' });
    await new Promise((r) => setTimeout(r, 0));

    expect(calls).toHaveLength(2);
    for (const call of calls) {
      expect(call.headers).toMatchObject({
        'X-Kopees-SDK': `react-native/${SDK_VERSION}`,
        'X-Kopees-Platform': 'ios 18.2',
        'X-Kopees-App-Version': '2.0.0',
        'X-API-Key': 'kp_pub_test',
      });
    }
    expect(calls[0]?.url).toBe(
      `https://api.example.com/v1/flows/main_onboarding?userId=u1&schemaVersion=${DEMO_FLOW.schemaVersion}`,
    );
  });

  it('explains why it fell back, and only warns in debug or development builds', async () => {
    stubFetch(() => new Response(JSON.stringify({ error: 'Placement not found' }), { status: 404 }));
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});

    const quiet = await new KopeesClient({ userId: 'u1' }).loadFlow('typo', DEMO_FLOW);
    expect(quiet.source).toBe('fallback');
    expect(quiet.diagnostics).toMatchObject({ status: 404 });
    expect(quiet.diagnostics?.problem).toMatch(/isn't published/);
    expect(warn).not.toHaveBeenCalled();

    await new KopeesClient({ userId: 'u1', debug: true }).loadFlow('typo', DEMO_FLOW);
    expect(warn).toHaveBeenCalledWith(expect.stringMatching(/^\[Kopees\] Placement "typo" isn't published.*bundled fallback/));

    vi.stubGlobal('__DEV__', true);
    warn.mockClear();
    await new KopeesClient({ userId: 'u1' }).loadFlow('typo', DEMO_FLOW);
    expect(warn).toHaveBeenCalledTimes(1);
  });

  it('never throws when the network fails', async () => {
    stubFetch(() => {
      throw new TypeError('Network request failed');
    });
    vi.spyOn(console, 'warn').mockImplementation(() => {});
    const result = await new KopeesClient({ userId: 'u1' }).loadFlow('main_onboarding', DEMO_FLOW);
    expect(result.source).toBe('fallback');
    expect(result.diagnostics?.status).toBeNull();
    expect(result.diagnostics?.problem).toMatch(/Network request failed/);
  });
});

describe('verifyKopeesSetup', () => {
  it('prints a success line with the served version', async () => {
    const calls = stubFetch(() => flowResponse());
    const log = vi.spyOn(console, 'log').mockImplementation(() => {});
    const report = await verifyKopeesSetup({ placement: 'main_onboarding', apiUrl: 'https://api.example.com' });
    expect(calls[0]?.url.startsWith('https://api.example.com/v1/flows/main_onboarding?')).toBe(true);
    expect(report).toMatchObject({ ok: true, status: 200, flowVersion: DEMO_FLOW.version, sdkVersion: SDK_VERSION });
    expect(log).toHaveBeenCalledWith(expect.stringMatching(/^\[Kopees\] ✓ Kopees is set up/));
  });

  it('reports a rejected key without throwing', async () => {
    stubFetch(() => new Response('{}', { status: 401 }));
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    const report = await verifyKopeesSetup({ placement: 'main_onboarding', publishableKey: 'kp_pub_wrong' });
    expect(report.ok).toBe(false);
    expect(report.message).toMatch(/publishable key was rejected/);
    expect(warn).toHaveBeenCalledWith(expect.stringMatching(/^\[Kopees\] ✗/));
  });
});

describe('campaigns', () => {
  const memory = () => {
    const map = new Map<string, string>();
    return { getItem: (k: string) => map.get(k) ?? null, setItem: (k: string, v: string) => void map.set(k, v) };
  };
  /** The campaignId of the event sent after loading, or 'absent'. */
  async function sent(responses: Array<() => Response>, variantId = DEMO_FLOW.variantId, storage = memory()) {
    let body = '';
    for (const respond of responses) {
      stubFetch((url, init) => {
        if (!url.includes('/v1/events')) return respond();
        body = String(init.body);
        return new Response(null, { status: 202 });
      });
      const client = new KopeesClient({ userId: 'u1', storage });
      await client.loadFlow('main', DEMO_FLOW);
      client.track({ event: 'flow_started', flowId: 'f', variantId, placement: 'main' });
      await client.flush();
    }
    const [event] = (JSON.parse(body) as { events: Array<Record<string, unknown>> }).events;
    return 'campaignId' in event! ? event.campaignId : 'absent';
  }
  const ok = (extra: object) => () => new Response(JSON.stringify({ flow: DEMO_FLOW, ...extra }), { status: 200, headers: { ETag: 'W/"x"' } });
  const notModified = () => new Response(null, { status: 304 });
  const down = () => new Response('{}', { status: 500 });

  it('sends back the campaign the flow came from, also when the flow comes from the cache', async () => {
    expect(await sent([ok({ campaignId: 'c1' })])).toBe('c1');
    expect(await sent([ok({ campaignId: 'c1' }), notModified])).toBe('c1');
    expect(await sent([ok({ campaignId: 'c1' }), down])).toBe('c1');
    expect(await sent([ok({ campaignId: null })])).toBeNull();
  });

  it('says no campaign for the bundled flow, and nothing for servers without campaigns', async () => {
    expect(await sent([down])).toBeNull();
    expect(await sent([ok({})])).toBe('absent');
    expect(await sent([ok({ campaignId: 'c1' })], 'another-flow')).toBe('absent');
  });
});
