import { describe, expect, it } from 'vitest';
import { InMemoryFlowRepository } from './store.js';
import { SdkHealthMonitor, assessSdkInstall, identifySdkClient, type SdkHeartbeat, type SdkInstall } from './sdkHealth.js';

const base: SdkInstall = {
  installKey: 'k',
  placement: 'welcome',
  sdk: 'react-native/0.4.0',
  platform: 'ios',
  osVersion: '18.2',
  appVersion: '1.0.0',
  keyPrefix: null,
  firstSeenAt: '2026-12-20T10:00:00.000Z',
  lastSeenAt: '2026-12-20T10:00:00.000Z',
  lastFetchAt: '2026-12-20T10:00:00.000Z',
  lastEventAt: null,
  lastStatus: 200,
  flowVersion: 3,
  variantId: 'control',
};
const at = (iso: string) => Date.parse(iso);

describe('assessSdkInstall', () => {
  it('classifies activity by last request time', () => {
    expect(assessSdkInstall(base, at('2026-12-20T10:01:00Z')).activity).toBe('live');
    expect(assessSdkInstall(base, at('2026-12-20T12:00:00Z')).activity).toBe('recent');
    const stale = assessSdkInstall(base, at('2026-12-23T10:00:00Z'));
    expect(stale.activity).toBe('stale');
    expect(stale.health).toBe('warning');
  });

  it('explains a too-old SDK (426) as an error', () => {
    const report = assessSdkInstall({ ...base, lastStatus: 426 }, at('2026-12-20T10:00:05Z'));
    expect(report.health).toBe('error');
    expect(report.checks.find((c) => c.id === 'flow')?.detail).toMatch(/newer SDK/);
  });

  it('passes the version check for any SDK that identifies itself', () => {
    const report = assessSdkInstall({ ...base, sdk: 'react-native/1.0.0' }, at('2026-12-20T10:00:05Z'));
    expect(report.checks.find((c) => c.id === 'sdk_version')?.state).toBe('pass');
  });
});

describe('identifySdkClient', () => {
  const source = (headers: Record<string, string>, query: Record<string, string> = {}) => ({
    header: (n: string) => headers[n] ?? null,
    query: (n: string) => query[n] ?? null,
  });

  it('cleans header values before they are stored', () => {
    const client = identifySdkClient(
      source({ 'X-Kopees-SDK': 'react-native/0.4.0<script>"', 'X-Kopees-Platform': 'Android 34', 'X-Kopees-App-Version': 'x'.repeat(100) }),
      'flow_fetch',
    );
    expect(client?.sdk).toBe('react-native/0.4.0<script>');
    expect(client?.sdk).not.toContain('"');
    expect(client?.platform).toBe('android');
    expect(client?.osVersion).toBe('34');
    expect(client?.appVersion).toHaveLength(32);
  });
});

describe('SdkHealthMonitor', () => {
  it('writes an unchanged heartbeat at most every 10s but reports changes immediately', async () => {
    const repo = new InMemoryFlowRepository();
    let writes = 0;
    const store = {
      recordSdkHeartbeat: (h: SdkHeartbeat, when: string) => {
        writes += 1;
        return repo.recordSdkHeartbeat(h, when);
      },
      listSdkInstalls: () => repo.listSdkInstalls(),
    };
    const broadcasts: string[] = [];
    const monitor = new SdkHealthMonitor(store, (r) => broadcasts.push(r.health));
    const hb: SdkHeartbeat = {
      placement: 'welcome', sdk: 'react-native/0.4.0', platform: 'ios', osVersion: null, appVersion: null,
      keyPrefix: null, kind: 'flow_fetch', status: 200, flowVersion: 1, variantId: 'control',
    };
    const t0 = at('2026-12-20T10:00:00Z');
    await monitor.record(hb, t0);
    await monitor.record(hb, t0 + 2_000);
    expect(writes).toBe(1);
    await monitor.record({ ...hb, status: 404 }, t0 + 3_000);
    expect(writes).toBe(2);
    await monitor.record({ ...hb, status: 404 }, t0 + 14_000);
    expect(writes).toBe(3);
    expect(broadcasts).toEqual(['healthy', 'error', 'error']);
  });
});
