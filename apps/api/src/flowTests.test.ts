import { describe, expect, it } from 'vitest';
import { DEMO_FLOW, type AnalyticsEvent } from '@kopees/core';
import { createApiApp } from './app.js';
import { openMigratedNodeSqlite } from './db/nodeSqlite.js';
import { SqlFlowRepository } from './db/sqlRepository.js';
import { FlowTests, NEEDED_PER_FLOW, chanceToBeat, judge, type StartTestInput } from './flowTests.js';
import { InMemoryFlowRepository, type FlowRepository } from './store.js';

const { placement } = DEMO_FLOW;
const input: StartTestInput = {
  name: 'Short or long',
  placement,
  platform: 'all',
  goal: { type: 'completed' },
  controlId: 'control',
  shares: { control: 50, b: 50 },
};
let nextUser = 0;
/** `starts` new people on a flow, of whom `done` finish it. */
const people = (variantId: string, starts: number, done: number): AnalyticsEvent[] =>
  Array.from({ length: starts }, (_, i) => {
    const base = { flowId: 'f', variantId, placement, userId: `u${nextUser++}`, timestamp: Date.now() };
    return [{ ...base, event: 'flow_started' as const }, ...(i < done ? [{ ...base, event: 'flow_completed' as const }] : [])];
  }).flat();

const implementations: Array<[string, () => Promise<FlowRepository>]> = [
  ['memory', async () => new InMemoryFlowRepository()],
  ['SQLite', async () => SqlFlowRepository.open(await openMigratedNodeSqlite(':memory:'), 'default', { seedDemo: true })],
];

describe.each(implementations)('FlowTests (%s)', (_name, create) => {
  async function setup() {
    const repo = await create();
    for (const variantId of ['b', 'c']) await repo.saveFlow(placement, { ...DEMO_FLOW, variantId, name: variantId.toUpperCase() });
    const weights = async () =>
      (await repo.getPlacement(placement))!.variants.map((v) => [v.weight, v.platformWeights?.ios ?? null, v.platformWeights?.android ?? null]);
    return { repo, tests: new FlowTests(repo), weights };
  }

  it('counts only people who arrive while it runs', async () => {
    const { repo, tests, weights } = await setup();
    await repo.recordEvents(people('control', 20, 20));
    const started = await tests.start(input);
    expect(await weights()).toEqual([[50, null, null], [50, null, null], [0, null, null]]);
    await repo.recordEvents([...people('control', 10, 4), ...people('b', 10, 6)]);
    const [running] = await tests.list();
    expect(running!.variants.map((v) => [v.id, v.starts, v.reached, v.rate])).toEqual([['control', 10, 4, 40], ['b', 10, 6, 60]]);
    expect(running!.verdict.status).toBe('collecting');

    // Ending freezes the results; a winner goes live for everyone.
    const ended = await tests.end(started.id, 'b');
    await repo.recordEvents(people('b', 5, 0));
    expect((await tests.list())[0]).toEqual(ended);
    expect(ended).toMatchObject({ winner: 'b', endedBy: 'person' });
    expect(await weights()).toEqual([[0, null, null], [100, null, null], [0, null, null]]);
    await expect(tests.end(started.id)).rejects.toMatchObject({ status: 409 });
  });

  it('can test one platform, and leaves the other alone', async () => {
    const { repo, tests, weights } = await setup();
    await repo.setTraffic(placement, { shares: { control: 100 }, android: { c: 100 } });
    const { id } = await tests.start({ ...input, platform: 'ios' });
    expect(await weights()).toEqual([[100, 50, 0], [0, 50, 0], [0, 0, 100]]);
    await repo.recordEvents(people('b', 3, 3), 'android');
    await repo.recordEvents(people('b', 2, 1), 'ios');
    expect((await tests.list())[0]!.variants[1]).toMatchObject({ starts: 2, reached: 1 });
    await tests.end(id, 'b');
    expect(await weights()).toEqual([[100, 0, 0], [0, 100, 0], [0, 0, 100]]);
  });

  it('ends when someone changes who sees its flows, and not otherwise', async () => {
    const { tests } = await setup();
    await tests.start({ ...input, platform: 'ios' });
    const ios = { control: 50, b: 50 };
    await tests.setTraffic(placement, { shares: { c: 100 }, ios });
    expect((await tests.list())[0]!.endedAt).toBeNull();
    await expect(tests.setTraffic(placement, { shares: { control: 1 } })).rejects.toThrow('add up to 100');
    expect((await tests.list())[0]!.endedAt).toBeNull();
    await tests.setTraffic(placement, { shares: { c: 100 } });
    expect((await tests.list())[0]).toMatchObject({ endedBy: 'split_changed', winner: null });
  });

  it('refuses tests that could not work', async () => {
    const { repo, tests } = await setup();
    const status = (patch: Partial<StartTestInput>) => tests.start({ ...input, ...patch }).then(() => 201, (e: { status: number }) => e.status);
    expect(await status({ shares: { control: 100 } })).toBe(400);
    expect(await status({ shares: { control: 50, b: 49 } })).toBe(400);
    expect(await status({ shares: { control: 50, nope: 50 } })).toBe(400);
    expect(await status({ controlId: 'c' })).toBe(400);
    expect(await status({ goal: { type: 'screen', screenId: 'nope' } })).toBe(400);
    expect(await status({ placement: 'none' })).toBe(404);
    expect((await repo.getPlacement(placement))!.variants.map((v) => v.weight)).toEqual([100, 0, 0]);
    expect(await status({})).toBe(201);
    expect(await status({})).toBe(409);
  });

  it('says when a flow was published again during the test', async () => {
    const { repo, tests } = await setup();
    await tests.start({ ...input, goal: { type: 'screen', screenId: DEMO_FLOW.screens[1]!.id } });
    await repo.saveFlow(placement, { ...DEMO_FLOW, variantId: 'b' });
    expect((await tests.list())[0]!.variants.map((v) => v.changed)).toEqual([false, true]);
  });
});

describe('the verdict', () => {
  const v = (id: string, starts: number, reached: number) => ({ id, starts, reached });

  it('knows the chance that one rate beats another', () => {
    expect(chanceToBeat(v('a', 100, 50), v('b', 100, 50))).toBeCloseTo(0.5, 5);
    // z = 1.96 is the textbook 97.5%.
    const n = 100_000;
    expect(chanceToBeat(v('a', n, n * 0.5 + 1.96 * Math.sqrt(n * 0.5)), v('b', n, n * 0.5))).toBeCloseTo(0.975, 2);
    expect(chanceToBeat(v('a', 100, 80), v('b', 100, 20)) + chanceToBeat(v('b', 100, 20), v('a', 100, 80))).toBeCloseTo(1, 6);
  });

  it('waits for enough people, however good it looks', () => {
    expect(judge([v('a', 200, 20), v('b', 200, 180)]).status).toBe('collecting');
    const n = NEEDED_PER_FLOW;
    expect(judge([v('a', n, n * 0.5), v('b', n, n * 0.56)])).toEqual({ status: 'winner', variantId: 'b' });
    expect(judge([v('a', n, n * 0.56), v('b', n, n * 0.5)])).toEqual({ status: 'winner', variantId: 'a' });
    expect(judge([v('a', n, n * 0.5), v('b', n, n * 0.51)]).status).toBe('no_difference');
  });

  it('rarely names a winner between equal flows', () => {
    // A fixed generator, so the test never flakes.
    let seed = 7;
    const random = () => (seed = (seed * 48271) % 2147483647) / 2147483647;
    const sample = () => Array.from({ length: NEEDED_PER_FLOW }, () => (random() < 0.4 ? 1 : 0)).reduce<number>((a, b) => a + b, 0);
    let wrong = 0;
    for (let i = 0; i < 400; i++) if (judge([v('a', NEEDED_PER_FLOW, sample()), v('b', NEEDED_PER_FLOW, sample())]).status === 'winner') wrong++;
    expect(wrong / 400).toBeLessThan(0.08);
  });
});

describe('A/B test routes', () => {
  it('need the key to start and end, and survive a restart', async () => {
    const repo = new InMemoryFlowRepository();
    await repo.saveFlow(placement, { ...DEMO_FLOW, variantId: 'b' });
    const app = createApiApp({ repo, studioApiKey: 'k' });
    const send = (path: string, body: unknown, key?: string) =>
      app.request(`/v1/studio/tests${path}`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', ...(key ? { 'X-API-Key': key } : {}) },
        body: JSON.stringify(body),
      });
    const body = { name: 'T', placement, controlId: 'control', shares: input.shares };
    expect((await send('', body)).status).toBe(401);
    expect((await send('', { ...body, name: '' }, 'k')).status).toBe(400);
    const res = await send('', body, 'k');
    expect(res.status).toBe(201);
    const { test } = (await res.json()) as { test: { id: string; platform: string; goal: object; baseline?: unknown } };
    expect(test).toMatchObject({ platform: 'all', goal: { type: 'completed' } });
    expect(test.baseline).toBeUndefined();

    const restored = new FlowTests(new InMemoryFlowRepository(JSON.parse(JSON.stringify(repo.exportState()))));
    expect((await restored.list()).map((t) => t.id)).toEqual([test.id]);
    expect((await send(`/${test.id}/end`, {})).status).toBe(401);
    expect((await send('/nope/end', {}, 'k')).status).toBe(404);
    expect((await send(`/${test.id}/end`, { winner: 'x' }, 'k')).status).toBe(400);
    expect((await send(`/${test.id}/end`, {}, 'k')).status).toBe(200);
    const list = (await (await app.request('/v1/studio/tests', { headers: { 'X-API-Key': 'k' } })).json()) as { tests: object[] };
    expect(list.tests).toHaveLength(1);
  });
});
