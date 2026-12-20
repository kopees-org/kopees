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
