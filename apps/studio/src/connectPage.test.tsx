import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { ConnectPage, isInstallLive, mergeInstall, type SdkInstallReport } from './ConnectPage';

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
