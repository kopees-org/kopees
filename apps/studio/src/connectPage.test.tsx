import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { ConnectPage, isInstallLive, mergeInstall, type SdkInstallReport } from './ConnectPage';
import { saveSdk, savedSdk, sdkSetup, type Sdk } from './sdkSetup';

const install = (overrides: Partial<SdkInstallReport> = {}): SdkInstallReport => ({
  installKey: 'main_onboarding|react-native/0.4.0|ios|2.3.1',
  placement: 'main_onboarding',
  sdk: 'react-native/0.4.0',
  platform: 'ios',
  osVersion: '18.2',
  appVersion: '2.3.1',
  keyPrefix: 'kp_pub_exampleid',
  firstSeenAt: new Date().toISOString(),
  lastSeenAt: new Date().toISOString(),
  lastEventAt: null,
  lastStatus: 200,
  flowVersion: 6,
  activity: 'live',
  health: 'healthy',
  checks: [
    { id: 'connected', label: 'SDK reached Kopees', state: 'pass', detail: 'Last request 1s ago.' },
    { id: 'flow', label: 'Flow delivered', state: 'pass', detail: 'main_onboarding v6 (variant control).' },
    { id: 'analytics', label: 'Analytics arriving', state: 'pending', detail: 'Waiting for the first batch.' },
    { id: 'sdk_version', label: 'SDK version', state: 'pass', detail: 'react-native/0.4.0' },
  ],
  ...overrides,
});

const render = (installs: SdkInstallReport[], statusLoaded = true) =>
  renderToStaticMarkup(
    <ConnectPage placement="main_onboarding" installs={installs} statusLoaded={statusLoaded} liveConnected onRefresh={() => {}} />,
  );

describe('Connect app page', () => {
  it('shows setup snippets with the current placement and a waiting state', () => {
    const html = render([]);
    expect(html).toContain('Connect your app');
    expect(html).toContain('npm install @kopees/react-native @kopees/core');
    expect(html).toContain('placement=&quot;main_onboarding&quot;');
    expect(html).toContain('publishableKey=&quot;kp_pub_…&quot;');
    expect(html).toContain('verifyKopeesSetup');
    expect(html).toContain('Waiting for your app…');
    expect(html).toContain('Listening');
  });

  it('lists live installs with their health checks', () => {
    const html = render([install()]);
    expect(html).toContain('iOS 18.2 · app 2.3.1');
    expect(html).toContain('1 live install right now.');
    expect(html).toContain('Flow delivered');
    expect(html).toContain('main_onboarding v6 (variant control).');
    expect(html).toContain('state-pending');
    expect(html).toContain('kp_pub_exampleid…');
    expect(html).not.toContain('Waiting for your app…');
  });

  it('marks failing installs and idle ones', () => {
    const old = new Date(Date.now() - 3 * 60 * 60_000).toISOString();
    const html = render([install({ health: 'error', lastSeenAt: old, platform: 'android', osVersion: '35' })]);
    expect(html).toContain('health-error');
    expect(html).toContain('Android 35');
    expect(html).toContain('3 h ago');
    expect(html).toContain('No app has checked in during the last 2 minutes.');
  });

  it('merges streamed heartbeats newest first without duplicates', () => {
    const a = install({ installKey: 'a', lastSeenAt: '2026-12-20T10:00:00.000Z' });
    const b = install({ installKey: 'b', lastSeenAt: '2026-12-20T10:01:00.000Z' });
    const a2 = install({ installKey: 'a', lastSeenAt: '2026-12-20T10:02:00.000Z' });
    expect(mergeInstall(mergeInstall([a], b), a2).map((i) => i.installKey)).toEqual(['a', 'b']);
    expect(isInstallLive(a, Date.parse('2026-12-20T10:01:59Z'))).toBe(true);
    expect(isInstallLive(a, Date.parse('2026-12-20T10:02:01Z'))).toBe(false);
  });
});

describe('code for each SDK', () => {
  const target = { apiUrl: 'https://api.example.com', placement: 'main_onboarding', key: 'kp_pub_abc' };
  const all = (sdk: Sdk, overrides: Partial<Parameters<typeof sdkSetup>[1]> = {}) => JSON.stringify(sdkSetup(sdk, { ...target, ...overrides }));

  afterEach(() => vi.unstubAllGlobals());

  it('has the server, placement and key in every one', () => {
    for (const sdk of ['react-native', 'ios', 'android'] as const) {
      const setup = sdkSetup(sdk, target);
      for (const code of [setup.render.code, setup.verify]) {
        expect(code).toContain('https://api.example.com');
        expect(code).toContain('main_onboarding');
        expect(code).toContain('kp_pub_abc');
      }
      expect(setup.localNote).toBeUndefined();
    }
  });

  it('leaves the key out for a server with a single workspace', () => {
    for (const sdk of ['react-native', 'ios', 'android'] as const) expect(all(sdk, { key: null })).not.toMatch(/publishableKey|X-API-Key|null/);
  });

  it('uses the address an Android emulator needs for this computer', () => {
    const local = { apiUrl: 'http://localhost:8787', key: null };
    expect(sdkSetup('android', { ...target, ...local }).render.code).toContain('apiUrl = "http://10.0.2.2:8787"');
    // Run on the computer itself.
    expect(sdkSetup('android', { ...target, ...local }).offline?.code).toContain('"http://localhost:8787/v1/flows/main_onboarding');
    expect(sdkSetup('ios', { ...target, ...local }).render.code).toContain('apiURL: "http://localhost:8787"');
    expect(sdkSetup('ios', { ...target, ...local }).localNote).toContain('https');
  });

  it('opens with the SDK picked last', () => {
    const store = new Map<string, string>();
    vi.stubGlobal('localStorage', { getItem: (k: string) => store.get(k) ?? null, setItem: (k: string, v: string) => void store.set(k, v) });
    expect(savedSdk()).toBe('react-native');
    saveSdk('android');
    const html = render([]);
    expect(html).toContain('KopeesOnboarding(');
    expect(html).toContain('Save the live flow in your app');
    expect(html).not.toContain('npm install');
    store.set('kopees.sdk', 'cobol');
    expect(savedSdk()).toBe('react-native');
  });
});
