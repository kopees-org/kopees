import { describe, expect, it } from 'vitest';
import { DEMO_FLOW, type AnalyticsEvent, type Flow } from '@kopees/core';
import { createApiApp } from './app.js';
import { InMemoryKeyStore, hashKey, looksLikeKopeesKey, type KeyStore } from './keys.js';
import { InMemoryFlowRepository } from './store.js';
import { inMemoryWorkspaceRepo } from './tenancy.js';
import { openMigratedNodeSqlite } from './db/nodeSqlite.js';
import { SqlKeyStore } from './db/sqlKeyStore.js';
import { SqlFlowRepository } from './db/sqlRepository.js';
import type { SqlDatabase } from './db/sql.js';

const LEGACY = 'legacy_workspace_key';

interface Setup {
  app: ReturnType<typeof createApiApp>;
  keys: KeyStore;
  db?: SqlDatabase;
}

/** The same multi-workspace server, on SQL and in memory. */
const setups: Array<[string, () => Promise<Setup>]> = [
  [
    'SQL (node:sqlite)',
    async () => {
      const db = await openMigratedNodeSqlite(':memory:');
      const keys = new SqlKeyStore(db);
      const app = createApiApp({
        repo: await SqlFlowRepository.open(db, 'default', { seedDemo: true }),
        openWorkspaceRepo: (id) => SqlFlowRepository.open(db, id),
        keys,
        studioApiKey: LEGACY,
        requireAuth: true,
      });
      return { app, keys, db };
    },
  ],
  [
    'in memory',
    async () => {
      const keys = new InMemoryKeyStore();
      const app = createApiApp({
        repo: new InMemoryFlowRepository(),
        openWorkspaceRepo: inMemoryWorkspaceRepo,
        keys,
        studioApiKey: LEGACY,
        requireAuth: true,
      });
      return { app, keys };
    },
  ],
];

const SDK_HEADERS = {
  'X-Kopees-SDK': 'react-native/0.4.0',
  'X-Kopees-Platform': 'ios 18.2',
  'X-Kopees-App-Version': '2.3.1',
};

function flowFor(placement: string, title: string): Flow {
  return { ...structuredClone(DEMO_FLOW), id: `flow_${placement}`, placement, name: title };
}

async function workspaceWithKeys(keys: KeyStore, name: string) {
  const ws = await keys.createWorkspace(name, 'test');
  const secret = await keys.createKey(ws.id, 'secret', 'Server', 'test');
  const publishable = await keys.createKey(ws.id, 'publishable', 'iOS app', 'test');
  return { id: ws.id, secret: secret.key, publishable: publishable.key, publishableId: publishable.record.id };
}

async function publish(app: Setup['app'], key: string, flow: Flow) {
  return app.request(`/v1/studio/placements/${flow.placement}/publish`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'X-API-Key': key },
    body: JSON.stringify(flow),
  });
}

/** Heartbeats are written after the response: wait for them. */
async function eventually<T>(read: () => Promise<T>, done: (value: T) => boolean): Promise<T> {
  for (let i = 0; i < 50; i++) {
    const value = await read();
    if (done(value)) return value;
    await new Promise((r) => setTimeout(r, 10));
  }
  return read();
}

const event = (placement: string, userId: string, name: AnalyticsEvent['event']): AnalyticsEvent => ({
  flowId: `flow_${placement}`,
  variantId: DEMO_FLOW.variantId,
  placement,
  event: name,
  userId,
  timestamp: Date.now(),
});

describe.each(setups)('API keys and workspace isolation: %s', (_name, create) => {
  it('creates keys with the right shape and stores only a hash', async () => {
    const { keys, db } = await create();
    const ws = await keys.createWorkspace('Acme', 'test');
    const { key, record } = await keys.createKey(ws.id, 'publishable', 'App', 'test');

    expect(key).toMatch(/^kp_pub_[0-9A-Za-z]{32}$/);
    expect(looksLikeKopeesKey(key)).toBe(true);
    expect(record.prefix).toBe(key.slice(0, 16));
    expect(JSON.stringify(await keys.listKeys(ws.id))).not.toContain(key);

    if (db) {
      const row = await db.prepare('SELECT key_hash FROM api_keys WHERE id = ?').bind(record.id).first<{ key_hash: string }>();
      expect(row?.key_hash).toBe(await hashKey(key));
      const dump = await db.prepare('SELECT * FROM api_keys').all();
      expect(JSON.stringify(dump.results)).not.toContain(key);
      const audit = await db.prepare("SELECT action FROM audit_log WHERE workspace_id = ? ORDER BY id").bind(ws.id).all<{ action: string }>();
      expect(audit.results.map((r) => r.action)).toEqual(['workspace.create', 'key.create']);
    }
  });

  it('keeps each workspace’s flows private to its keys', async () => {
    const { app, keys } = await create();
    const a = await workspaceWithKeys(keys, 'A');
    const b = await workspaceWithKeys(keys, 'B');

    expect((await publish(app, a.secret, flowFor('a_only', 'A onboarding'))).status).toBe(200);

    // A's publishable key reads A's flow.
    const own = await app.request('/v1/flows/a_only?userId=u1', { headers: { 'X-API-Key': a.publishable } });
    expect(own.status).toBe(200);
    expect(((await own.json()) as { flow: Flow }).flow.name).toBe('A onboarding');

    // B's keys, a keyless request and the legacy key can't.
    for (const headers of [{ 'X-API-Key': b.publishable }, { 'X-API-Key': b.secret }, {}, { 'X-API-Key': LEGACY }] as Record<string, string>[]) {
      expect((await app.request('/v1/flows/a_only?userId=u1', { headers })).status).toBe(404);
    }

    // Studio listings are per workspace too.
    const listB = await app.request('/v1/studio/placements', { headers: { 'X-API-Key': b.secret } });
    expect(((await listB.json()) as { placements: unknown[] }).placements).toEqual([]);
    const listA = await app.request('/v1/studio/placements', { headers: { Authorization: `Bearer ${a.secret}` } });
    expect(((await listA.json()) as { placements: Array<{ placement: string }> }).placements.map((p) => p.placement)).toEqual(['a_only']);

    // A new workspace starts without the demo flow, while `default` keeps it.
    expect((await app.request(`/v1/flows/${DEMO_FLOW.placement}`, { headers: { 'X-API-Key': a.publishable } })).status).toBe(404);
    expect((await app.request(`/v1/flows/${DEMO_FLOW.placement}`)).status).toBe(200);
  });

  it('routes analytics to the key’s workspace', async () => {
    const { app, keys } = await create();
    const a = await workspaceWithKeys(keys, 'A');
    const b = await workspaceWithKeys(keys, 'B');
    await publish(app, a.secret, flowFor('shared_name', 'A'));
    await publish(app, b.secret, flowFor('shared_name', 'B'));

    const send = await app.request('/v1/events', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'X-API-Key': a.publishable },
      body: JSON.stringify({ events: [event('shared_name', 'u1', 'flow_started')] }),
    });
    expect(send.status).toBe(202);

    const funnel = async (key: string) =>
      ((await (await app.request('/v1/studio/analytics/shared_name', { headers: { 'X-API-Key': key } })).json()) as {
        variants: Array<{ starts: number }>;
      }).variants[0]?.starts;
    expect(await funnel(a.secret)).toBe(1);
    expect(await funnel(b.secret)).toBe(0);
  });

  it('limits publishable keys to public routes and rejects bad keys', async () => {
    const { app, keys } = await create();
    const a = await workspaceWithKeys(keys, 'A');

    expect((await app.request('/v1/workspace', { headers: { 'X-API-Key': a.publishable } })).status).toBe(403);
    expect((await publish(app, a.publishable, flowFor('x', 'x'))).status).toBe(403);
    expect((await app.request('/v1/keys', { headers: { 'X-API-Key': a.publishable } })).status).toBe(403);

    const forged = `kp_pub_${'A'.repeat(32)}`;
    expect((await app.request('/v1/flows/x', { headers: { 'X-API-Key': forged } })).status).toBe(401);
    expect((await app.request('/v1/workspace', { headers: { 'X-API-Key': `kp_sec_${'B'.repeat(32)}` } })).status).toBe(401);
    // Auth is required for private routes, and the legacy key still works.
    expect((await app.request('/v1/workspace')).status).toBe(401);
    expect((await app.request('/v1/workspace', { headers: { 'X-API-Key': LEGACY } })).status).toBe(200);
  });

  it('creates, lists and revokes keys over HTTP, scoped to the caller’s workspace', async () => {
    const { app, keys } = await create();
    const a = await workspaceWithKeys(keys, 'A');
    const b = await workspaceWithKeys(keys, 'B');

    const created = await app.request('/v1/keys', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'X-API-Key': a.secret },
      body: JSON.stringify({ kind: 'publishable', name: 'Android app' }),
    });
    expect(created.status).toBe(201);
    const { key, record } = (await created.json()) as { key: string; record: { id: string; prefix: string } };
    expect(key.startsWith(record.prefix)).toBe(true);
    expect((await app.request('/v1/flows/none', { headers: { 'X-API-Key': key } })).status).toBe(404);

    const list = (await (await app.request('/v1/keys', { headers: { 'X-API-Key': a.secret } })).json()) as {
      keys: Array<{ id: string; name: string | null }>;
    };
    expect(list.keys.map((k) => k.name)).toEqual(['Server', 'iOS app', 'Android app']);
    expect(JSON.stringify(list)).not.toContain(key);

    // B can't revoke A's key.
    expect((await app.request(`/v1/keys/${record.id}`, { method: 'DELETE', headers: { 'X-API-Key': b.secret } })).status).toBe(404);

    const revoke = await app.request(`/v1/keys/${record.id}`, { method: 'DELETE', headers: { 'X-API-Key': a.secret } });
    expect(revoke.status).toBe(200);
    expect((await app.request('/v1/flows/none', { headers: { 'X-API-Key': key } })).status).toBe(401);

    const bad = await app.request('/v1/keys', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'X-API-Key': a.secret },
      body: JSON.stringify({ kind: 'admin' }),
    });
    expect(bad.status).toBe(400);
  });

  it('shows a live SDK install per workspace, with health checks', async () => {
    const { app, keys } = await create();
    const a = await workspaceWithKeys(keys, 'A');
    await publish(app, a.secret, flowFor('welcome', 'Welcome'));

    const status = async (key: string) =>
      ((await (await app.request('/v1/studio/sdk-status', { headers: { 'X-API-Key': key } })).json()) as {
        installs: Array<{
          sdk: string;
          platform: string;
          osVersion: string | null;
          appVersion: string | null;
          keyPrefix: string | null;
          lastStatus: number | null;
          flowVersion: number | null;
          activity: string;
          health: string;
          checks: Array<{ id: string; state: string }>;
        }>;
      }).installs;

    expect(await status(a.secret)).toEqual([]);

    const res = await app.request('/v1/flows/welcome?userId=u1&schemaVersion=1', {
      headers: { ...SDK_HEADERS, 'X-API-Key': a.publishable },
    });
    expect(res.status).toBe(200);
    expect(res.headers.get('X-Flow-Variant')).toBe(DEMO_FLOW.variantId);

    const [install] = await eventually(() => status(a.secret), (list) => list.length > 0);
    expect(install).toMatchObject({
      sdk: 'react-native/0.4.0',
      platform: 'ios',
      osVersion: '18.2',
      appVersion: '2.3.1',
      keyPrefix: a.publishable.slice(0, 16),
      lastStatus: 200,
      flowVersion: 1,
      activity: 'live',
      health: 'healthy',
    });
    expect(Object.fromEntries(install!.checks.map((c) => [c.id, c.state]))).toEqual({
      connected: 'pass',
      flow: 'pass',
      analytics: 'pending',
      sdk_version: 'pass',
    });

    // Analytics from the same app turn the analytics check green.
    await app.request('/v1/events', {
      method: 'POST',
      headers: { ...SDK_HEADERS, 'Content-Type': 'application/json', 'X-API-Key': a.publishable },
      body: JSON.stringify({ events: [event('welcome', 'u1', 'flow_started')] }),
    });
    const [withEvents] = await eventually(
      () => status(a.secret),
      (list) => list[0]?.checks.some((c) => c.id === 'analytics' && c.state === 'pass') ?? false,
    );
    expect(withEvents?.checks.find((c) => c.id === 'analytics')?.state).toBe('pass');

    // Isolation: the default workspace sees none of it.
    expect(await status(LEGACY)).toEqual([]);
  });
});

describe('SDK detection', () => {
  async function devApp() {
    const app = createApiApp({ repo: new InMemoryFlowRepository(), studioApiKey: LEGACY });
    const installs = async () =>
      ((await (await app.request('/v1/studio/sdk-status', { headers: { 'X-API-Key': LEGACY } })).json()) as {
        installs: Array<{ sdk: string; platform: string; lastStatus: number; health: string; checks: Array<{ id: string; state: string }> }>;
      }).installs;
    return { app, installs };
  }

  it('recognises SDKs older than 0.4 by their request shape, and flags them', async () => {
    const { app, installs } = await devApp();
    await app.request(`/v1/flows/${DEMO_FLOW.placement}?userId=u1&schemaVersion=1`, {
      headers: { 'User-Agent': 'okhttp/4.12.0' },
    });
    const [install] = await eventually(installs, (list) => list.length > 0);
    expect(install).toMatchObject({ sdk: 'react-native/<0.4', platform: 'android', lastStatus: 200, health: 'warning' });
    expect(install?.checks.find((c) => c.id === 'sdk_version')?.state).toBe('warn');
  });

  it('reports a missing placement as an error', async () => {
    const { app, installs } = await devApp();
    await app.request('/v1/flows/typo_onboarding?userId=u1&schemaVersion=1', { headers: SDK_HEADERS });
    const [install] = await eventually(installs, (list) => list.length > 0);
    expect(install?.health).toBe('error');
    expect(install?.checks.find((c) => c.id === 'flow')?.state).toBe('fail');
  });

  it('ignores requests that are not from the SDK (Studio, curl, browsers)', async () => {
    const { app, installs } = await devApp();
    await app.request(`/v1/flows/${DEMO_FLOW.placement}`, { headers: { 'User-Agent': 'curl/8.7.1' } });
    await new Promise((r) => setTimeout(r, 30));
    expect(await installs()).toEqual([]);
  });

  it('streams heartbeats to connected Studios', async () => {
    const repo = new InMemoryFlowRepository();
    const app = createApiApp({ repo, studioApiKey: LEGACY });
    const res = await app.request('/v1/workspace/events', { headers: { 'X-API-Key': LEGACY } });
    const reader = res.body!.getReader();
    const decoder = new TextDecoder();
    let text = decoder.decode((await reader.read()).value); // initial snapshot

    await app.request(`/v1/flows/${DEMO_FLOW.placement}?userId=u1&schemaVersion=1`, { headers: SDK_HEADERS });
    while (!text.includes('event: sdk_heartbeat')) {
      text += decoder.decode((await reader.read()).value);
    }
    await reader.cancel();
    expect(text).toContain('"sdk":"react-native/0.4.0"');
    expect(text).toContain('"health":"healthy"');
  });

  it('keeps zero-config dev working: keyless Studio calls and keyless SDK calls use the default workspace', async () => {
    const app = createApiApp({ repo: new InMemoryFlowRepository(), keys: new InMemoryKeyStore(), openWorkspaceRepo: inMemoryWorkspaceRepo });
    expect((await app.request('/v1/workspace')).status).toBe(200);
    expect((await app.request(`/v1/flows/${DEMO_FLOW.placement}`)).status).toBe(200);
    // A stale non-Kopees value on a public route is ignored, as before API keys existed.
    expect((await app.request(`/v1/flows/${DEMO_FLOW.placement}`, { headers: { 'X-API-Key': 'old-value' } })).status).toBe(200);
  });

  it('answers 501 for key management when no key store is configured', async () => {
    const app = createApiApp({ repo: new InMemoryFlowRepository(), studioApiKey: LEGACY });
    expect((await app.request('/v1/keys', { headers: { 'X-API-Key': LEGACY } })).status).toBe(501);
    expect((await app.request('/v1/flows/x', { headers: { 'X-API-Key': `kp_pub_${'C'.repeat(32)}` } })).status).toBe(401);
  });
});

describe('an instance that serves one workspace (a Cloudflare Durable Object)', () => {
  it('serves its own workspace and answers 404 to keys for any other', async () => {
    const keys = new InMemoryKeyStore();
    const a = await workspaceWithKeys(keys, 'A');
    const b = await workspaceWithKeys(keys, 'B');
    const { WorkspaceRouter } = await import('./tenancy.js');
    const repo = new InMemoryFlowRepository({ placements: [], events: [] });
    const app = createApiApp({
      router: new WorkspaceRouter({ workspaceId: a.id, defaultRepo: repo }),
      primaryWorkspaceId: a.id,
      keys,
      studioApiKey: LEGACY,
      requireAuth: true,
    });

    expect((await publish(app, a.secret, flowFor('mine', 'A'))).status).toBe(200);
    expect((await app.request('/v1/flows/mine', { headers: { 'X-API-Key': a.publishable } })).status).toBe(200);
    expect((await app.request('/v1/flows/mine', { headers: { 'X-API-Key': b.publishable } })).status).toBe(404);
    expect((await app.request('/v1/studio/placements', { headers: { 'X-API-Key': b.secret } })).status).toBe(404);
    // Keyless and legacy-key requests belong to `default`, which this instance doesn't serve.
    expect((await app.request('/v1/flows/mine')).status).toBe(404);
    expect((await app.request('/v1/workspace', { headers: { 'X-API-Key': LEGACY } })).status).toBe(404);
    expect((await app.request('/health')).status).toBe(200);
  });
});
