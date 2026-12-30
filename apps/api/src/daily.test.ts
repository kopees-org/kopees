import { readFileSync } from 'node:fs';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { DEMO_FLOW, type AnalyticsEvent } from '@kopees/core';
import { createApiApp } from './app.js';
import { openMigratedNodeSqlite } from './db/nodeSqlite.js';
import { SqlFlowRepository } from './db/sqlRepository.js';
import { MAX_DAILY_VERSIONS } from './funnel.js';
import { InMemoryFlowRepository, type FlowRepository } from './store.js';

const { placement, variantId } = DEMO_FLOW;
const event = (userId: string, name: AnalyticsEvent['event'], patch: Partial<AnalyticsEvent> = {}): AnalyticsEvent => ({
  event: name, flowId: 'f', variantId, placement, userId, timestamp: Date.now(), ...patch,
});
const rows = async (repo: FlowRepository, from = '2026-01-01', to = '2026-12-31') =>
  (await repo.getDaily(placement, from, to)).map((d) => `${d.day} ${d.event}${d.screenId && ` ${d.screenId}`} ${d.platform} ${d.users}`).sort();

afterEach(() => void vi.useRealTimers());

describe.each<[string, () => Promise<FlowRepository>]>([
  ['memory', async () => new InMemoryFlowRepository()],
  ['SQLite', async () => SqlFlowRepository.open(await openMigratedNodeSqlite(':memory:'), 'default', { seedDemo: true })],
])('daily counts (%s)', (_name, create) => {
  it('count each person on the first day they reach a step, by the server’s clock', async () => {
    vi.useFakeTimers({ toFake: ['Date'], now: new Date('2026-03-01T23:59:00Z') });
    const repo = await create();
    const screenId = DEMO_FLOW.entryScreenId;
    await repo.recordEvents([event('a', 'flow_started'), event('a', 'flow_started'), event('a', 'screen_viewed', { screenId })], 'ios');
    vi.setSystemTime(new Date('2026-03-02T00:01:00Z'));
    // `b`'s phone thinks it's 2031.
    await repo.recordEvents([event('a', 'flow_started'), event('a', 'flow_completed'), event('b', 'flow_started', { timestamp: Date.parse('2031-01-01') })], 'android');
    await repo.recordEvents([event('x', 'screen_viewed', { screenId: 'made_up' })]);
    expect(await rows(repo)).toEqual([
      '2026-03-01 flow_started ios 1',
      `2026-03-01 screen_viewed ${screenId} ios 1`,
      '2026-03-02 flow_completed android 1',
      '2026-03-02 flow_started android 1',
    ]);
    expect(await rows(repo, '2026-03-02', '2026-03-02')).toHaveLength(2);
    expect(await repo.getDailyOfAll('2026-03-01', '2026-03-02')).toEqual(await repo.getDaily(placement, '2026-03-01', '2026-03-02'));
    const total = (await rows(repo)).filter((r) => r.includes('flow_started')).length;
    expect((await repo.getFunnel(placement))[0]!.starts).toBe(total);
  });
});

describe.each<[string, () => Promise<FlowRepository>]>([
  ['memory', async () => new InMemoryFlowRepository()],
  ['SQLite', async () => SqlFlowRepository.open(await openMigratedNodeSqlite(':memory:'), 'default', { seedDemo: true })],
])('answers to the notification prompt (%s)', (_name, create) => {
  const answer = (userId: string, result: unknown, type = 'push') => event(userId, 'permission_responded', { screenId: 'any', properties: { type, result } });

  it('count each person once per answer, and leave out other permissions', async () => {
    vi.useFakeTimers({ toFake: ['Date'], now: new Date('2026-03-01T12:00:00Z') });
    const repo = await create();
    await repo.recordEvents([answer('a', 'granted'), answer('a', 'granted'), answer('b', 'denied'), answer('c', 'granted', 'location'), answer('d', 'maybe')], 'ios');
    // Later, in another batch: `a` again, and `b` changes their mind.
    await repo.recordEvents([answer('a', 'granted'), answer('b', 'granted')], 'ios');
    await repo.recordEvents([event('e', 'permission_responded')], 'ios');
    expect(await rows(repo)).toEqual(['2026-03-01 notifications_allowed ios 2', '2026-03-01 notifications_denied ios 1']);
    expect((await repo.getFunnel(placement))[0]).toMatchObject({ starts: 0, completions: 0 });
  });
});

describe.each<[string, () => Promise<FlowRepository>]>([
  ['memory', async () => new InMemoryFlowRepository()],
  ['SQLite', async () => SqlFlowRepository.open(await openMigratedNodeSqlite(':memory:'), 'default', { seedDemo: true })],
])('time to complete (%s)', (_name, create) => {
  const done = (userId: string, durationMs?: unknown) => event(userId, 'flow_completed', durationMs === undefined ? {} : { properties: { durationMs } });

  it('counts how long the first completion took, in ranges', async () => {
    vi.useFakeTimers({ toFake: ['Date'], now: new Date('2026-03-01T12:00:00Z') });
    const repo = await create();
    await repo.recordEvents([done('a', 31_000), done('a', 5_000), done('b', 44_999), done('c', 9_000_000), done('old'), done('odd', 'soon'), done('neg', -1)], 'ios');
    await repo.recordEvents([done('b', 2_000), done('old', 2_000)], 'ios');
    expect(await rows(repo)).toEqual([
      '2026-03-01 completed_in 1800- ios 1',
      '2026-03-01 completed_in 30-45 ios 2',
      '2026-03-01 flow_completed ios 6',
    ]);
    expect((await repo.getFunnel(placement))[0]!.completions).toBe(6);
  });
});

describe.each<[string, () => Promise<FlowRepository>]>([
  ['memory', async () => new InMemoryFlowRepository()],
  ['SQLite', async () => SqlFlowRepository.open(await openMigratedNodeSqlite(':memory:'), 'default', { seedDemo: true })],
])('skips and back taps (%s)', (_name, create) => {
  const [first, second] = DEMO_FLOW.screens.map((s) => s.id) as [string, string];
  const tap = (userId: string, from: unknown, via: unknown, screenId = second) => event(userId, 'screen_viewed', { screenId, properties: { from, via } });

  it('count each person once per screen they left', async () => {
    vi.useFakeTimers({ toFake: ['Date'], now: new Date('2026-03-01T12:00:00Z') });
    const repo = await create();
    await repo.recordEvents([tap('a', first, 'skip'), tap('a', first, 'skip'), tap('b', second, 'back', first)], 'ios');
    await repo.recordEvents([tap('a', first, 'skip'), event('b', 'flow_completed', { properties: { from: second, via: 'skip' } })], 'ios');
    // Made-up screens and taps count only as the view they came with.
    await repo.recordEvents([tap('c', 'made_up', 'skip'), tap('d', first, 'constructor'), tap('e', 7, 'back')], 'ios');
    expect((await rows(repo)).filter((r) => !r.includes('viewed'))).toEqual([
      '2026-03-01 flow_completed ios 1',
      `2026-03-01 skipped ${first} ios 1`,
      `2026-03-01 skipped ${second} ios 1`,
      `2026-03-01 went_back ${second} ios 1`,
    ].sort());
    const [flow] = await repo.getFunnel(placement);
    expect(flow!.steps.slice(0, 2).map((s) => s.views)).toEqual([1, 4]);
  });
});

describe.each<[string, () => Promise<FlowRepository>]>([
  ['memory', async () => new InMemoryFlowRepository()],
  ['SQLite', async () => SqlFlowRepository.open(await openMigratedNodeSqlite(':memory:'), 'default', { seedDemo: true })],
])('what an app showed (%s)', (_name, create) => {
  const open = (userId: string, shown: unknown, patch: Partial<AnalyticsEvent> = {}) => event(userId, 'flow_started', { properties: { shown }, ...patch });

  it('counts each person once per kind, and a bundled flow that was never published', async () => {
    vi.useFakeTimers({ toFake: ['Date'], now: new Date('2026-03-01T12:00:00Z') });
    const repo = await create();
    await repo.recordEvents([open('a', 'latest'), open('a', 'latest'), open('b', 'bundled'), open('old', undefined), open('odd', 'constructor')], 'ios');
    await repo.recordEvents([open('a', 'latest'), open('a', 'saved')], 'ios');
    const unpublished = { variantId: 'only_in_the_app' };
    await repo.recordEvents([open('c', 'bundled', unpublished), open('c', 'bundled', { variantId: 'another' }), open('d', 'latest', unpublished)], 'ios');
    await repo.recordEvents([open('c', 'bundled', unpublished), open('e', 'bundled', { placement: 'made_up' })], 'ios');
    expect(await rows(repo)).toEqual([
      '2026-03-01 flow_started ios 4',
      '2026-03-01 opened_bundled ios 1',
      '2026-03-01 opened_bundled ios 1',
      '2026-03-01 opened_latest ios 1',
      '2026-03-01 opened_saved ios 1',
    ]);
    const daily = await repo.getDaily(placement, '2026-03-01', '2026-03-01');
    expect(daily.filter((d) => d.event === 'opened_bundled').map((d) => d.variantId).sort()).toEqual(['', variantId].sort());
  });
});

describe.each<[string, () => Promise<FlowRepository>]>([
  ['memory', async () => new InMemoryFlowRepository()],
  ['SQLite', async () => SqlFlowRepository.open(await openMigratedNodeSqlite(':memory:'), 'default', { seedDemo: true })],
])('quiz answers (%s)', (_name, create) => {
  const answer = (userId: string, properties: Record<string, unknown>) => event(userId, 'answer_selected', { screenId: 'any', properties });
  const quiz = (type: 'quiz_single' | 'quiz_multi') => DEMO_FLOW.screens.flatMap((s) => s.blocks).find((b) => b.type === type) as { answerKey: string; options: Array<{ id: string }> };

  it('count each person once per option, and only options the flow has', async () => {
    vi.useFakeTimers({ toFake: ['Date'], now: new Date('2026-03-01T12:00:00Z') });
    const repo = await create();
    const { answerKey: one, options: [a, b] } = quiz('quiz_single');
    const { answerKey: many, options: [x, y] } = quiz('quiz_multi');
    // `p` changes their mind. Multiple choice sends every picked option again on each tap.
    await repo.recordEvents([answer('p', { key: one, value: a!.id }), answer('p', { key: one, value: a!.id }), answer('q', { key: one, value: a!.id })], 'ios');
    await repo.recordEvents([answer('p', { key: one, value: b!.id }), answer('p', { key: many, value: [x!.id] }), answer('p', { key: many, value: [x!.id, y!.id, y!.id] }), answer('q', { key: many, value: [] })], 'ios');
    await repo.recordEvents([
      answer('r', { key: one, value: 'made_up' }), answer('r', { key: 'made_up', value: a!.id }), answer('r', { key: 'name', typed: true }),
      answer('r', { key: 'constructor', value: 'name' }), answer('r', { key: one, value: { id: a!.id } }), answer('r', {}),
    ], 'ios');
    expect(await rows(repo)).toEqual([
      `2026-03-01 answered ${one} ios 2`,
      `2026-03-01 answered ${many} ios 1`,
      `2026-03-01 chose ${one}:${a!.id} ios 2`,
      `2026-03-01 chose ${one}:${b!.id} ios 1`,
      `2026-03-01 chose ${many}:${x!.id} ios 1`,
      `2026-03-01 chose ${many}:${y!.id} ios 1`,
    ].sort());
  });
});

describe.each<[string, () => Promise<FlowRepository>]>([
  ['memory', async () => new InMemoryFlowRepository()],
  ['SQLite', async () => SqlFlowRepository.open(await openMigratedNodeSqlite(':memory:'), 'default', { seedDemo: true })],
])('loading time (%s)', (_name, create) => {
  const [first, second] = DEMO_FLOW.screens.map((s) => s.id) as [string, string];
  const view = (userId: string, readyMs: unknown, patch: Record<string, unknown> = {}, screenId = first) =>
    event(userId, 'screen_viewed', { screenId, properties: { first: true, readyMs, ...patch } });

  it('counts how long each person’s first screen took, in ranges', async () => {
    vi.useFakeTimers({ toFake: ['Date'], now: new Date('2026-03-01T12:00:00Z') });
    const repo = await create();
    await repo.recordEvents([view('a', 220), view('a', 40), view('b', 299.5), view('c', 60_000), view('d', 'fast'), view('e', -1)], 'ios');
    // Later screens don't wait for the flow, and coming back doesn't count again.
    await repo.recordEvents([view('a', 5, { first: false }, second), view('b', 10), event('old', 'screen_viewed', { screenId: first })], 'ios');
    expect(await rows(repo)).toEqual([
      '2026-03-01 loaded_in 200-300 ios 2',
      '2026-03-01 loaded_in 5000- ios 1',
      `2026-03-01 screen_viewed ${first} ios 6`,
      `2026-03-01 screen_viewed ${second} ios 1`,
    ].sort());
  });
});

describe.each<[string, () => Promise<FlowRepository>]>([
  ['memory', async () => new InMemoryFlowRepository()],
  ['SQLite', async () => SqlFlowRepository.open(await openMigratedNodeSqlite(':memory:'), 'default', { seedDemo: true })],
])('daily counts by app version (%s)', (_name, create) => {
  const at = (day: string) => Date.parse(`${day}T10:00:00Z`);
  const byVersion = async (repo: FlowRepository, day: string) =>
    (await repo.getDaily(placement, day, day)).filter((d) => d.event === 'flow_started').map((d) => `${d.appVersion ?? 'none'} ${d.users}`).sort();

  it('count each person once, under the version they had', async () => {
    const repo = await create();
    const screenId = DEMO_FLOW.entryScreenId;
    await repo.recordEvents([event('a', 'flow_started'), event('b', 'flow_started')], 'ios', at('2026-03-01'), '1.0.0');
    await repo.recordEvents([event('a', 'flow_started'), event('c', 'flow_started'), event('c', 'screen_viewed', { screenId, properties: { first: true, readyMs: 120 } })], 'ios', at('2026-03-01'), '1.1.0');
    await repo.recordEvents([event('d', 'flow_started')], 'ios', at('2026-03-01'));
    expect(await byVersion(repo, '2026-03-01')).toEqual(['1.0.0 2', '1.1.0 1', 'none 1']);
    expect((await repo.getDaily(placement, '2026-03-01', '2026-03-01')).find((d) => d.event === 'loaded_in')?.appVersion).toBe('1.1.0');
    expect((await repo.getFunnel(placement))[0]!.starts).toBe(4);
  });

  it('stop at a limit of versions a day, and nobody gets lost', async () => {
    const repo = await create();
    for (let i = 0; i < MAX_DAILY_VERSIONS + 5; i++) await repo.recordEvents([event(`u${i}`, 'flow_started')], 'ios', at('2026-03-01'), `1.${i}`);
    await repo.recordEvents([event('late', 'flow_started')], 'ios', at('2026-03-01'), '1.0');
    const rows = await byVersion(repo, '2026-03-01');
    expect(rows).toHaveLength(MAX_DAILY_VERSIONS + 1);
    expect(rows).toContain('1.0 2');
    expect(rows).toContain('none 5');
    // The next day starts over.
    await repo.recordEvents([event('next', 'flow_started')], 'ios', at('2026-03-02'), '9.9');
    expect(await byVersion(repo, '2026-03-02')).toEqual(['9.9 1']);
  });
});

it('app versions survive a restart, next to days counted before them', async () => {
  const first = new InMemoryFlowRepository();
  await first.recordEvents([event('a', 'flow_started')], 'ios', Date.parse('2026-03-01'));
  const again = new InMemoryFlowRepository(JSON.parse(JSON.stringify(first.exportState())));
  for (const [i, user] of ['b', 'c'].entries()) await again.recordEvents([event(user, 'flow_started')], 'ios', Date.parse('2026-03-01'), i ? '1.0' : undefined);
  const daily = new InMemoryFlowRepository(JSON.parse(JSON.stringify(again.exportState()))).getDaily(placement, '2026-03-01', '2026-03-01');
  expect((await daily).map((d) => [d.appVersion, d.users])).toEqual([[undefined, 2], ['1.0', 1]]);
});

it('migrations 0016 and 0023 keep the days counted before versions', async () => {
  const db = await openMigratedNodeSqlite(':memory:');
  const repo = await SqlFlowRepository.open(db, 'default', { seedDemo: true });
  const read = (name: string) => readFileSync(new URL(`../migrations/${name}`, import.meta.url), 'utf8');
  await db.exec('DROP TABLE funnel_daily');
  const before = read('0010_funnel_daily.sql');
  await db.exec(before.slice(before.indexOf('CREATE TABLE'), before.indexOf(';') + 1));
  await db
    .prepare("INSERT INTO funnel_daily (workspace_id, placement, day, variant_id, event, platform, users) VALUES ('default', ?, '2026-03-01', ?, 'flow_started', 'ios', 7)")
    .bind(placement, variantId)
    .run();
  await db.exec(read('0016_daily_app_version.sql'));
  await db.exec(read('0023_flow_version_counts.sql'));
  expect(await rows(repo)).toEqual(['2026-03-01 flow_started ios 7']);
  expect((await repo.getDaily(placement, '2026-03-01', '2026-03-01'))[0]).not.toHaveProperty('appVersion');
  expect((await repo.getDaily(placement, '2026-03-01', '2026-03-01'))[0]).not.toHaveProperty('flowVersion');
});

describe.each<[string, () => Promise<FlowRepository>]>([
  ['memory', async () => new InMemoryFlowRepository()],
  ['SQLite', async () => SqlFlowRepository.open(await openMigratedNodeSqlite(':memory:'), 'default', { seedDemo: true })],
])('counts by flow version (%s)', (_name, create) => {
  const byVersion = async (repo: FlowRepository) =>
    (await repo.getDaily(placement, '2026-03-01', '2026-03-02')).filter((d) => d.event === 'flow_started').map((d) => `v${d.flowVersion} ${d.users}`).sort();

  it('count each person once, under the version they had', async () => {
    vi.useFakeTimers({ toFake: ['Date'], now: new Date('2026-03-01T12:00:00Z') });
    const repo = await create();
    const first = DEMO_FLOW.version;
    // Older SDKs don't say, so they had the live one.
    await repo.recordEvents([event('a', 'flow_started'), event('b', 'flow_started', { flowVersion: first })], 'ios');
    vi.setSystemTime(new Date('2026-03-02T12:00:00Z'));
    await repo.saveFlow(placement, { ...DEMO_FLOW, screens: DEMO_FLOW.screens.slice(0, 2), name: 'Shorter' });
    // `d`'s phone still shows the old one. `a` was counted already, and `e` counts once though both versions are in the batch.
    await repo.recordEvents([
      event('a', 'flow_started'), event('c', 'flow_started'), event('d', 'flow_started', { flowVersion: first }),
      event('e', 'flow_started', { flowVersion: first }), event('e', 'flow_started', { flowVersion: first + 1 }),
      event('made_up', 'flow_started', { flowVersion: 999 }),
    ], 'ios');
    expect(await byVersion(repo)).toEqual(['v0 1', `v${first} 2`, `v${first} 2`, `v${first + 1} 1`]);
    expect((await repo.getFunnel(placement))[0]!.starts).toBe(6);

    expect((await repo.listVersions(placement)).map((v) => [v.variantId, v.version])).toEqual([[variantId, first], [variantId, first + 1]]);
    expect((await repo.getVersion(placement, variantId, first))!.screens).toHaveLength(DEMO_FLOW.screens.length);
    expect((await repo.getVersion(placement, variantId, first + 1))!.name).toBe('Shorter');
    expect(await repo.getVersion(placement, variantId, 99)).toBeUndefined();
  });
});

it('GET /v1/studio/analytics/:placement/versions lists versions and gives one', async () => {
  const app = createApiApp({ repo: new InMemoryFlowRepository(), studioApiKey: 'k', requireAuth: true });
  const get = (path: string) => app.request(`/v1/studio/analytics/${placement}/versions${path}`, { headers: { 'X-API-Key': 'k' } });
  expect(((await (await get('')).json()) as { versions: unknown[] }).versions).toHaveLength(1);
  expect(((await (await get(`/${variantId}/${DEMO_FLOW.version}`)).json()) as { flow: { name: string } }).flow.name).toBe(DEMO_FLOW.name);
  expect((await get(`/${variantId}/99`)).status).toBe(404);
  expect((await app.request(`/v1/studio/analytics/${placement}/versions`)).status).toBe(401);
});

it('POST /v1/events counts the app version from the SDK’s header', async () => {
  const repo = new InMemoryFlowRepository();
  const app = createApiApp({ repo, studioApiKey: 'k' });
  await app.request('/v1/events', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'X-API-Key': 'k', 'X-Kopees-App-Version': '2.3.1' },
    body: JSON.stringify({ events: [event('a', 'flow_started')] }),
  });
  const today = new Date().toISOString().slice(0, 10);
  const res = await app.request(`/v1/studio/analytics/${placement}/daily?from=${today}&to=${today}`, { headers: { 'X-API-Key': 'k' } });
  expect(((await res.json()) as { daily: Array<{ appVersion?: string }> }).daily[0]!.appVersion).toBe('2.3.1');
});

describe('daily counts from before they existed', () => {
  const old = [
    event('a', 'flow_started', { timestamp: Date.parse('2026-02-01T10:00:00Z') }),
    event('a', 'flow_started', { timestamp: Date.parse('2026-02-03T10:00:00Z') }),
    event('b', 'flow_started', { timestamp: Date.parse('2026-02-03T10:00:00Z') }),
  ];
  const expected = ['2026-02-01 flow_started other 1', '2026-02-03 flow_started other 1'];

  it('are worked out from stored events (Durable Object)', async () => {
    const { placements } = new InMemoryFlowRepository().exportState();
    const repo = new InMemoryFlowRepository({ placements, events: old, funnelCounts: [] });
    expect(await rows(repo)).toEqual(expected);
    const again = new InMemoryFlowRepository(JSON.parse(JSON.stringify(repo.exportState())));
    expect(await rows(again)).toEqual(expected);
  });

  it('are worked out from stored events (migration)', async () => {
    const db = await openMigratedNodeSqlite(':memory:');
    const repo = await SqlFlowRepository.open(db, 'default', { seedDemo: true });
    for (const e of [...old, event('c', 'flow_started', { timestamp: Date.parse('2099-01-01') })]) {
      await db
        .prepare('INSERT INTO events (workspace_id, placement, variant_id, event, user_id, occurred_at) VALUES (?, ?, ?, ?, ?, ?)')
        .bind('default', e.placement, e.variantId, e.event, e.userId, e.timestamp)
        .run();
    }
    const sql = readFileSync(new URL('../migrations/0010_funnel_daily.sql', import.meta.url), 'utf8');
    await db.prepare(sql.slice(sql.indexOf('INSERT INTO')).replace(/;\s*$/, '')).run();
    expect(await rows(repo, '2020-01-01', '2100-01-01')).toEqual(expected);
  });
});

it('GET /v1/studio/analytics/:placement/daily checks the range', async () => {
  const app = createApiApp({ repo: new InMemoryFlowRepository(), studioApiKey: 'k', requireAuth: true });
  const get = (query: string, key = 'k') => app.request(`/v1/studio/analytics/${placement}/daily${query}`, { headers: { 'X-API-Key': key } });
  expect((await get('?from=2026-01-01&to=2026-01-31')).status).toBe(200);
  expect((await get('?from=2026-01-01&to=2026-01-31', 'nope')).status).toBe(401);
  for (const bad of ['', '?from=2026-02-01&to=2026-01-01', '?from=2020-01-01&to=2026-01-01', '?from=x&to=2026-01-01', '?from=2026-13-01&to=2026-13-02'])
    expect((await get(bad)).status).toBe(400);
});

it('serves the days of every placement at once', async () => {
  const repo = new InMemoryFlowRepository();
  await repo.saveFlow('tour', { ...DEMO_FLOW, placement: 'tour' });
  await repo.recordEvents([event('a', 'flow_started'), { ...event('a', 'flow_started'), placement: 'tour' }], 'ios');
  const app = createApiApp({ repo, studioApiKey: 'k', requireAuth: true });
  const get = (query: string, key = 'k') => app.request(`/v1/studio/daily?${query}`, { headers: { 'X-API-Key': key } });
  const today = new Date().toISOString().slice(0, 10);
  const { daily, historyDays } = (await (await get(`from=${today}&to=${today}`)).json()) as { daily: Array<{ placement: string; users: number }>; historyDays: null };
  expect(daily.map((d) => [d.placement, d.users]).sort()).toEqual([[placement, 1], ['tour', 1]].sort());
  expect(historyDays).toBeNull();
  expect((await get('from=2026-01-01')).status).toBe(400);
  expect((await get(`from=${today}&to=${today}`, 'wrong')).status).toBe(401);
});
