import { describe, expect, it } from 'vitest';
import { DatabaseSync } from 'node:sqlite';
import { DEMO_FLOW, type AnalyticsEvent } from '@kopees/core';
import { createApiApp } from './app.js';
import { SqlitePeopleLedger } from './peopleLedger.js';
import { InMemoryFlowRepository, type FlowRepository } from './store.js';
import { applyMigrations, type SqlDatabase } from './db/sql.js';
import { loadMigrations, openMigratedNodeSqlite } from './db/nodeSqlite.js';
import { SqlFlowRepository } from './db/sqlRepository.js';

async function freshDb(): Promise<SqlDatabase> {
  return openMigratedNodeSqlite(':memory:');
}

async function addWorkspace(db: SqlDatabase, id: string): Promise<void> {
  await db.prepare('INSERT INTO workspaces (id, name, slug) VALUES (?, ?, ?)').bind(id, id, id).run();
}

const event = (e: Partial<AnalyticsEvent> & Pick<AnalyticsEvent, 'event' | 'userId'>): AnalyticsEvent => ({
  flowId: DEMO_FLOW.id,
  variantId: DEMO_FLOW.variantId,
  placement: DEMO_FLOW.placement,
  timestamp: Date.now(),
  ...e,
});

/** Every FlowRepository must behave the same way. All of them run this suite. */
const implementations: Array<[string, () => Promise<FlowRepository>]> = [
  ['InMemoryFlowRepository', async () => new InMemoryFlowRepository()],
  [
    'InMemoryFlowRepository with a SQLite people list (Durable Objects)',
    async () => {
      const db = new DatabaseSync(':memory:');
      const people = new SqlitePeopleLedger({
        exec: (query, ...values) => {
          const rows = db.prepare(query).all(...values) as Array<Record<string, unknown>>;
          return { toArray: () => rows };
        },
      });
      return new InMemoryFlowRepository(undefined, { people, keepEvents: false });
    },
  ],
  ['SqlFlowRepository (node:sqlite)', async () => SqlFlowRepository.open(await freshDb(), 'default', { seedDemo: true })],
];

describe.each(implementations)('FlowRepository contract: %s', (_name, create) => {
  it('seeds the demo placement', async () => {
    const repo = await create();
    const config = await repo.getPlacement(DEMO_FLOW.placement);
    expect(config?.variants).toHaveLength(1);
    expect(config?.variants[0]?.flow.id).toBe(DEMO_FLOW.id);
    expect(await repo.getPlacement('missing')).toBeUndefined();
  });

  it('deletes raw events but keeps the totals, and counts returning people again', async () => {
    const repo = await create();
    const start = event({ event: 'flow_started', userId: 'a' });
    const starts = async () => (await repo.getFunnel(DEMO_FLOW.placement))[0]?.starts;
    await repo.recordEvents([start]);
    await repo.recordEvents([start]);
    expect(await starts()).toBe(1);
    await repo.deleteRawEvents();
    expect(await starts()).toBe(1);
    await repo.recordEvents([start]);
    expect(await starts()).toBe(2);
  });

  it("deletes one person's events and nobody else's, and keeps the totals", async () => {
    const repo = await create();
    const start = (userId: string) => event({ event: 'flow_started', userId });
    const starts = async () => (await repo.getFunnel(DEMO_FLOW.placement))[0]?.starts;
    await repo.recordEvents([start('a'), start('b'), start('A')]);
    expect(await repo.deletePerson('a')).toEqual({ found: true, pendingUntil: null });
    expect(await repo.deletePerson('a')).toMatchObject({ found: false });
    expect(await repo.deletePerson('%')).toMatchObject({ found: false });
    expect(await starts()).toBe(3);
    // Only the deleted person counts as new.
    await repo.recordEvents([start('a'), start('b'), start('A')]);
    expect(await starts()).toBe(4);
  });

  it('bumps the version on every publish and returns the saved flow', async () => {
    const repo = await create();
    const before = (await repo.getPlacement(DEMO_FLOW.placement))!.variants[0]!.flow.version;
    const saved = await repo.saveFlow(DEMO_FLOW.placement, { ...DEMO_FLOW, name: 'Edited' });
    const flow = saved.variants.find((v) => v.id === DEMO_FLOW.variantId)!.flow;
    expect(flow.name).toBe('Edited');
    expect(flow.version).toBe(before + 1);
    expect(flow.updatedAt).toBeTruthy();
  });

  it('notes what changed on a placement, once per day and kind', async () => {
    const repo = await create();
    const { placement } = DEMO_FLOW;
    const today = new Date().toISOString().slice(0, 10);
    const changes = (from = today, to = today) => repo.listChanges(placement, from, to);
    expect(await changes()).toEqual([]);
    await repo.saveFlow(placement, DEMO_FLOW);
    await repo.saveFlow(placement, DEMO_FLOW);
    await repo.saveFlow(placement, DEMO_FLOW, 'b');
    await repo.setTraffic(placement, { shares: { [DEMO_FLOW.variantId]: 50, b: 50 } });
    await repo.setCampaigns(placement, []);
    await repo.saveFlow(`${placement}_2`, DEMO_FLOW);
    const day = { placement, day: today };
    expect(await changes()).toEqual([
      { ...day, kind: 'published', variantId: DEMO_FLOW.variantId, version: 3 },
      { ...day, kind: 'published', variantId: 'b', version: 1 },
      { ...day, kind: 'split' },
      { ...day, kind: 'audiences' },
    ]);
    expect(await changes('2020-01-01', '2020-12-31')).toEqual([]);
  });

  it('remembers who published the live version, outside the flow', async () => {
    const repo = await create();
    const { placement } = DEMO_FLOW;
    const publisher = async (id: string) => (await repo.listPublishers()).find((p) => p.variantId === id)?.by;
    await repo.saveFlow(placement, { ...DEMO_FLOW, variantId: 'b' }, 'b', undefined, 'user:dana');
    expect(await publisher('b')).toBe('user:dana');
    const live = await repo.saveFlow(placement, { ...DEMO_FLOW, variantId: 'b' }, 'b', undefined, 'mcp');
    expect(await publisher('b')).toBe('mcp');
    // The placement is what apps download.
    expect(JSON.stringify([live, await repo.listPlacements()])).not.toMatch(/user:dana|"by"/);
    // An older server version doesn't say who: then nobody is named, not the one before.
    await repo.saveFlow(placement, { ...DEMO_FLOW, variantId: 'b' }, 'b');
    expect(await publisher('b')).not.toBe('mcp');
  });

  it('keeps variant order when a variant is republished, so A/B buckets stay stable', async () => {
    const repo = await create();
    await repo.saveFlow('ab', { ...DEMO_FLOW, variantId: 'a' }, 'a', 50);
    await repo.saveFlow('ab', { ...DEMO_FLOW, variantId: 'b' }, 'b', 50);
    await repo.saveFlow('ab', { ...DEMO_FLOW, variantId: 'a', name: 'A v2' }, 'a', 50);
    const config = await repo.getPlacement('ab');
    expect(config?.variants.map((v) => v.id)).toEqual(['a', 'b']);
    expect(config?.variants[0]?.flow.name).toBe('A v2');
  });

  it('sets shared and per-platform shares, keeps them on publish, and clears them', async () => {
    const repo = await create();
    for (const variantId of ['a', 'b']) await repo.saveFlow('split', { ...DEMO_FLOW, variantId });
    const read = async () => (await repo.getPlacement('split'))!.variants.map((v) => [v.weight, v.platformWeights]);

    await repo.setTraffic('split', { shares: { b: 100 }, ios: { a: 25, b: 75 } });
    expect(await read()).toEqual([[0, { ios: 25 }], [100, { ios: 75 }]]);
    await repo.saveFlow('split', { ...DEMO_FLOW, variantId: 'a' });
    expect(await read()).toEqual([[0, { ios: 25 }], [100, { ios: 75 }]]);
    await repo.setTraffic('split', { shares: { a: 50, b: 50 } });
    expect(await read()).toEqual([[50, undefined], [50, undefined]]);
  });

  it('refuses shares that do not fit the placement, and changes nothing', async () => {
    const repo = await create();
    const id = DEMO_FLOW.variantId;
    const set = (shares: Record<string, number>, ios?: Record<string, number>) => repo.setTraffic(DEMO_FLOW.placement, { shares, ios });
    await expect(set({ [id]: 99 })).rejects.toThrow('add up to 100');
    await expect(set({ [id]: 100 }, { [id]: 50 })).rejects.toThrow('"ios"');
    await expect(set({ [id]: 100, nope: 0 })).rejects.toThrow('nope');
    await expect(repo.setTraffic('missing', { shares: { a: 100 } })).rejects.toThrow('Nothing is published');
    expect((await repo.getPlacement(DEMO_FLOW.placement))!.variants[0]!.weight).toBe(100);
  });

  it('keeps each share when publishing, and starts a new variant at 0 next to a live one', async () => {
    const repo = await create();
    await repo.saveFlow('shares', { ...DEMO_FLOW, variantId: 'a' });
    await repo.saveFlow('shares', { ...DEMO_FLOW, variantId: 'b' });
    await repo.saveFlow('shares', { ...DEMO_FLOW, variantId: 'a' }, 'a', 25);
    const saved = await repo.saveFlow('shares', { ...DEMO_FLOW, variantId: 'a', name: 'Again' });
    expect(saved.variants.map((v) => [v.id, v.weight])).toEqual([
      ['a', 25],
      ['b', 0],
    ]);
  });

  it('lists every placement', async () => {
    const repo = await create();
    await repo.saveFlow('second', { ...DEMO_FLOW, placement: 'second' });
    const names = (await repo.listPlacements()).map((p) => p.placement).sort();
    expect(names).toEqual([DEMO_FLOW.placement, 'second'].sort());
  });

  it('computes funnels from unique users', async () => {
    const repo = await create();
    const firstScreen = DEMO_FLOW.screens[0]!.id;
    await repo.recordEvents([
      event({ event: 'flow_started', userId: 'u1' }),
      event({ event: 'flow_started', userId: 'u1' }), // duplicate user: counted once
      event({ event: 'flow_started', userId: 'u2' }),
      event({ event: 'screen_viewed', userId: 'u1', screenId: firstScreen }),
      event({ event: 'flow_completed', userId: 'u1' }),
    ]);
    const [funnel] = await repo.getFunnel(DEMO_FLOW.placement);
    expect(funnel).toMatchObject({ variantId: DEMO_FLOW.variantId, starts: 2, completions: 1, completionRate: 50 });
    expect(funnel?.steps.find((s) => s.screenId === firstScreen)).toMatchObject({ views: 1, conversionFromStart: 50 });
    expect(await repo.getFunnel('missing')).toEqual([]);
  });

  it('counts the people who opened a flow in a month, each once', async () => {
    const repo = await create();
    const month = new Date().toISOString().slice(0, 7);
    expect(await repo.countPeople(month)).toBe(0);
    await repo.saveFlow('second', { ...DEMO_FLOW, variantId: 'b' });
    await repo.recordEvents([
      event({ event: 'flow_started', userId: 'u1' }),
      event({ event: 'flow_started', userId: 'u1', placement: 'second', variantId: 'b' }),
      event({ event: 'flow_started', userId: 'u2' }),
      event({ event: 'flow_completed', userId: 'u3' }),
    ]);
    await repo.recordEvents([event({ event: 'flow_started', userId: 'u1' })]);
    expect(await repo.countPeople(month)).toBe(2);
    expect(await repo.countPeople('2020-01')).toBe(0);
  });

  it('splits results by platform, and counts nobody twice', async () => {
    const repo = await create();
    const started = (userId: string) => event({ event: 'flow_started', userId });
    await repo.recordEvents([started('a'), started('b'), started('a')], 'ios');
    await repo.recordEvents([started('a'), started('c')], 'android');
    await repo.recordEvents([started('d')]);
    const starts = async (platform?: 'ios' | 'android') => (await repo.getFunnel(DEMO_FLOW.placement, platform))[0]?.starts;
    expect([await starts('ios'), await starts('android'), await starts()]).toEqual([2, 1, 4]);
  });

  it('keeps a flow’s results when it stops being live, and ignores made-up flows', async () => {
    const repo = await create();
    const { placement } = DEMO_FLOW;
    await repo.saveFlow(placement, { ...DEMO_FLOW, variantId: 'b' });
    await repo.recordEvents([event({ event: 'flow_started', userId: 'u1' }), event({ event: 'flow_started', userId: 'u1', variantId: 'fake' })]);
    await repo.setTraffic(placement, { shares: { b: 100 } });
    await repo.recordEvents([event({ event: 'flow_started', userId: 'u2', variantId: 'b' })]);
    expect((await repo.getFunnel(placement)).map((v) => [v.variantId, v.starts])).toEqual([[DEMO_FLOW.variantId, 1], ['b', 1]]);
  });
});

describe('InMemoryFlowRepository results', () => {
  const batch = (from: number, count: number, variantId = 'b') =>
    Array.from({ length: count }, (_, i) => event({ event: 'flow_started', userId: `u${from + i}`, variantId }));

  it('survive a restart and a busy flow pushing out old events', async () => {
    const repo = new InMemoryFlowRepository();
    await repo.saveFlow(DEMO_FLOW.placement, { ...DEMO_FLOW, variantId: 'b' });
    await repo.recordEvents(batch(0, 3, DEMO_FLOW.variantId), 'ios');
    await repo.recordEvents(batch(0, 50_001), 'android');
    const restored = new InMemoryFlowRepository(JSON.parse(JSON.stringify(repo.exportState())));
    await restored.recordEvents(batch(50_000, 1), 'android'); // counted before the restart
    expect((await restored.getFunnel(DEMO_FLOW.placement)).map((v) => v.starts)).toEqual([3, 50_001]);
  });

  it('start from the stored events when no counts were saved', async () => {
    const repo = new InMemoryFlowRepository();
    await repo.recordEvents(batch(0, 3, DEMO_FLOW.variantId));
    const { placements, events } = repo.exportState();
    expect((await new InMemoryFlowRepository({ placements, events }).getFunnel(DEMO_FLOW.placement))[0]?.starts).toBe(3);
  });
});

describe('SqlFlowRepository', () => {
  it('isolates workspaces: one workspace never sees another one`s flows or events', async () => {
    const db = await freshDb();
    await addWorkspace(db, 'ws_a');
    await addWorkspace(db, 'ws_b');
    const a = await SqlFlowRepository.open(db, 'ws_a');
    const b = await SqlFlowRepository.open(db, 'ws_b');

    await a.saveFlow('onboarding', { ...DEMO_FLOW, name: 'A only' });
    await a.recordEvents([event({ event: 'flow_started', userId: 'u1', placement: 'onboarding' })]);

    expect(await b.getPlacement('onboarding')).toBeUndefined();
    expect(await b.listPlacements()).toEqual([]);
    expect(await b.getFunnel('onboarding')).toEqual([]);
    expect((await a.getFunnel('onboarding'))[0]?.starts).toBe(1);
  });

  it('keeps every published version and writes an audit entry', async () => {
    const db = await freshDb();
    const repo = await SqlFlowRepository.open(db, 'default', { actor: 'tester' });
    await repo.saveFlow('p', { ...DEMO_FLOW, name: 'v1' });
    await repo.saveFlow('p', { ...DEMO_FLOW, name: 'v2' });

    const versions = await db
      .prepare('SELECT version, created_by FROM flow_versions WHERE workspace_id = ? AND placement = ? ORDER BY version')
      .bind('default', 'p')
      .all<{ version: number; created_by: string }>();
    expect(versions.results).toEqual([
      { version: 1, created_by: 'tester' },
      { version: 2, created_by: 'tester' },
    ]);
    const audit = await db
      .prepare("SELECT COUNT(*) AS n FROM audit_log WHERE action = 'flow.publish' AND target = 'p/control'")
      .first<{ n: number }>();
    expect(audit?.n).toBe(2);
  });

  it('gives concurrent publishes of one variant distinct versions', async () => {
    const repo = await SqlFlowRepository.open(await freshDb(), 'default');
    await Promise.all([1, 2, 3].map((n) => repo.saveFlow('race', { ...DEMO_FLOW, name: `n${n}` })));
    expect((await repo.getPlacement('race'))?.variants[0]?.flow.version).toBe(3);
  });

  it('prunes analytics events older than the retention window', async () => {
    const db = await freshDb();
    const repo = await SqlFlowRepository.open(db, 'default', { seedDemo: true, eventRetentionDays: 1 });
    await repo.recordEvents([
      event({ event: 'flow_started', userId: 'old', timestamp: Date.now() - 3 * 86_400_000 }),
      event({ event: 'flow_started', userId: 'new' }),
    ]);
    const rows = await db.prepare('SELECT user_id FROM events').all<{ user_id: string }>();
    expect(rows.results.map((r) => r.user_id)).toEqual(['new']);
    expect((await repo.getFunnel(DEMO_FLOW.placement))[0]?.starts).toBe(2);
  });

  it('applies migrations once and records them like wrangler does', async () => {
    const db = await freshDb();
    expect(await applyMigrations(db, loadMigrations())).toEqual([]);
    const names = await db.prepare('SELECT name FROM d1_migrations').all<{ name: string }>();
    expect(names.results.map((r) => r.name)).toContain('0001_init.sql');
  });

  it('serves the public SDK contract through the API (ETag, 304, publish)', async () => {
    const repo = await SqlFlowRepository.open(await freshDb(), 'default', { seedDemo: true });
    const app = createApiApp({ repo, studioApiKey: 'k' });

    const res = await app.request(`/v1/flows/${DEMO_FLOW.placement}?userId=u1`);
    expect(res.status).toBe(200);
    const etag = res.headers.get('ETag')!;
    const again = await app.request(`/v1/flows/${DEMO_FLOW.placement}?userId=u1`, { headers: { 'If-None-Match': etag } });
    expect(again.status).toBe(304);

    const publish = await app.request(`/v1/studio/placements/${DEMO_FLOW.placement}/publish`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'X-API-Key': 'k' },
      body: JSON.stringify({ ...DEMO_FLOW, name: 'From SQL' }),
    });
    expect(publish.status).toBe(200);
    const after = await app.request(`/v1/flows/${DEMO_FLOW.placement}?userId=u1`, { headers: { 'If-None-Match': etag } });
    expect(after.status).toBe(200);
    expect(((await after.json()) as { flow: { name: string } }).flow.name).toBe('From SQL');
  });
});

describe('SQL event storage', () => {
  it('looks up whether a person was counted without reading other people’s events', async () => {
    const db = await freshDb();
    const { results } = await db
      .prepare(
        `EXPLAIN QUERY PLAN SELECT 1 FROM events
          WHERE workspace_id = ?1 AND placement = ?2 AND variant_id = ?3 AND event = ?4
            AND (?5 = '' OR screen_id = ?5) AND user_id = ?6`,
      )
      .bind('default', 'p', 'control', 'flow_started', '', 'u1')
      .all<{ detail: string }>();
    expect(results.map((r) => r.detail).join()).toContain('user_id=?');
  });
});
