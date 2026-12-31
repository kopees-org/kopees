import { describe, expect, it } from 'vitest';
import { DEMO_FLOW, chooseVariant, type AnalyticsEvent } from '@kopees/core';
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
/** `starts` new people on a flow, of whom `done` finish it. `campaignId` is what a new SDK sends back. */
const people = (variantId: string, starts: number, done: number, campaignId?: string | null): AnalyticsEvent[] =>
  Array.from({ length: starts }, (_, i) => {
    const base = { flowId: 'f', variantId, placement, userId: `u${nextUser++}`, timestamp: Date.now(), ...(campaignId === undefined ? {} : { campaignId }) };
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
    /** How many of 200 people get each flow. */
    const served = async (platform?: string) => {
      const config = (await repo.getPlacement(placement))!;
      const out: Record<string, number> = {};
      for (let i = 0; i < 200; i++) {
        const { id } = chooseVariant(config, `p${i}`, platform).variant;
        out[id] = (out[id] ?? 0) + 1;
      }
      return out;
    };
    return { repo, tests: new FlowTests(repo), weights, served };
  }

  it('counts only people who arrive while it runs', async () => {
    const { repo, tests, weights, served } = await setup();
    await repo.recordEvents(people('control', 20, 20));
    const started = await tests.start(input);
    // On top of the placement's own split, which stays.
    expect(await weights()).toEqual([[100, null, null], [0, null, null], [0, null, null]]);
    expect(Object.keys(await served()).sort()).toEqual(['b', 'control']);
    await repo.recordEvents([...people('control', 10, 4, started.id), ...people('b', 10, 6, started.id)]);
    const [running] = await tests.list();
    expect(running!.variants.map((v) => [v.id, v.starts, v.reached, v.rate])).toEqual([['control', 10, 4, 40], ['b', 10, 6, 60]]);
    expect(running!.verdict.status).toBe('collecting');

    // Ending freezes the results; a winner goes live for everyone.
    const ended = await tests.end(started.id, 'b');
    await repo.recordEvents(people('b', 5, 0, started.id));
    expect((await tests.list())[0]).toEqual(ended);
    expect(ended).toMatchObject({ winner: 'b', endedBy: 'person' });
    expect(await weights()).toEqual([[0, null, null], [100, null, null], [0, null, null]]);
    expect(await served()).toEqual({ b: 200 });
    expect((await repo.getPlacement(placement))!.campaigns).toBeUndefined();
    await expect(tests.end(started.id)).rejects.toMatchObject({ status: 409 });
  });

  it('can test one platform, and leaves the other alone', async () => {
    const { repo, tests, weights, served } = await setup();
    await repo.setTraffic(placement, { shares: { control: 100 }, android: { c: 100 } });
    const { id } = await tests.start({ ...input, platform: 'ios' });
    expect(Object.keys(await served('ios')).sort()).toEqual(['b', 'control']);
    expect(await served('android')).toEqual({ c: 200 });
    expect(await served()).toEqual({ control: 200 });
    await repo.recordEvents(people('b', 3, 3, null), 'android');
    await repo.recordEvents(people('b', 2, 1, id), 'ios');
    expect((await tests.list())[0]!.variants[1]).toMatchObject({ starts: 2, reached: 1 });
    await tests.end(id, 'b');
    expect(await weights()).toEqual([[100, 0, 0], [0, 100, 0], [0, 0, 100]]);
  });

  it('runs several on one placement: people get the first one that is for them', async () => {
    const { tests, served, repo } = await setup();
    const everyone = await tests.start({ ...input, name: 'Everyone', shares: { control: 50, c: 50 } });
    const ios = await tests.start({ ...input, name: 'iOS', platform: 'ios', controlId: 'b', shares: { b: 50, c: 50 } });
    const order = async () => (await tests.list()).map((t) => t.name);
    expect(await order()).toEqual(['Everyone', 'iOS']);
    expect(Object.keys(await served('ios')).sort()).toEqual(['c', 'control']);

    await tests.reorder(placement, [ios.id, everyone.id]);
    expect(await order()).toEqual(['iOS', 'Everyone']);
    expect(Object.keys(await served('ios')).sort()).toEqual(['b', 'c']);
    expect(Object.keys(await served('android')).sort()).toEqual(['c', 'control']);
    for (const bad of [[ios.id], [ios.id, ios.id], [ios.id, 'nope']]) await expect(tests.reorder(placement, bad)).rejects.toMatchObject({ status: 400 });

    // Paused: its people move on to the next one. A paused test keeps its place.
    await tests.setPaused(ios.id, true);
    expect(Object.keys(await served('ios')).sort()).toEqual(['c', 'control']);
    await tests.setPaused(ios.id, false);
    expect(Object.keys(await served('ios')).sort()).toEqual(['b', 'c']);

    // Publishing or changing the normal split leaves campaigns alone.
    await repo.saveFlow(placement, { ...DEMO_FLOW, variantId: 'b' });
    await tests.setTraffic(placement, { shares: { b: 100 } });
    expect((await repo.getPlacement(placement))!.campaigns).toHaveLength(2);
    expect((await repo.listPlacements())[0]!.campaigns).toHaveLength(2);

    await tests.end(ios.id);
    await tests.end(everyone.id);
    expect(await served('ios')).toEqual({ b: 200 });
  });

  it('keeps the results of campaigns that share a flow apart', async () => {
    const { repo, tests } = await setup();
    const one = await tests.start({ ...input, name: 'One' });
    const two = await tests.start({ ...input, name: 'Two', controlId: 'b', shares: { b: 50, c: 50 } });
    const starts = async () => Object.fromEntries((await tests.list()).map((t) => [t.name, t.variants.map((v) => v.starts)]));
    const batch = people('b', 3, 0, one.id);
    await repo.recordEvents([...batch, ...people('b', 5, 0, two.id), ...people('b', 7, 0, null)]);
    await repo.recordEvents(batch); // Sent twice: still the same people.
    expect(await starts()).toEqual({ One: [0, 3], Two: [5, 0] });
    // The flow's own results count everyone.
    const total = async () => (await repo.getFunnel(placement)).find((f) => f.variantId === 'b')!.starts;
    expect(await total()).toBe(15);

    // The same person in the other campaign counts there too, and once in the flow's total.
    await repo.recordEvents(batch.map((e) => ({ ...e, campaignId: two.id })));
    expect(await starts()).toEqual({ One: [0, 3], Two: [8, 0] });
    expect(await total()).toBe(15);

    // Made-up and ended campaigns don't count. A paused one still does, for people already in it.
    await repo.recordEvents(people('b', 4, 0, 'made_up'));
    await tests.setPaused(one.id, true);
    await repo.recordEvents(people('b', 1, 0, one.id));
    await tests.end(two.id);
    await repo.recordEvents(people('b', 9, 0, two.id));
    expect(await starts()).toEqual({ One: [0, 4], Two: [8, 0] });
  });

  it('counts screens and quiz answers for the campaign that gave the flow', async () => {
    const { repo, tests } = await setup();
    const { id } = await tests.start(input);
    const quiz = DEMO_FLOW.screens.flatMap((s) => s.blocks).find((b) => b.type === 'quiz_single')!;
    const option = quiz.options[0]!.id;
    const answer = (userId: string, campaignId: string | null): AnalyticsEvent => ({
      flowId: 'f', variantId: 'b', placement, userId, timestamp: Date.now(), event: 'answer_selected', campaignId, properties: { key: quiz.answerKey, value: option },
    });
    await repo.recordEvents([answer('q1', id), answer('q2', id), answer('q3', null)], 'ios');
    await repo.recordEvents([answer('q1', id)], 'ios'); // Again: still one person.
    const counts = await repo.getCampaignCounts(placement, id);
    expect(counts.map((c) => [c.variantId, c.event, c.screenId, c.platform, c.users]).sort()).toEqual([
      ['b', 'answered', quiz.answerKey, 'ios', 2],
      ['b', 'chose', `${quiz.answerKey}:${option}`, 'ios', 2],
    ]);
    expect(await repo.getCampaignCounts('elsewhere', id)).toEqual([]);
  });

  it('works out the campaign for SDKs that do not send it', async () => {
    const { repo, tests } = await setup();
    const { id } = await tests.start({ ...input, platform: 'ios' });
    const config = (await repo.getPlacement(placement))!;
    const start = (userId: string, variantId: string): AnalyticsEvent => ({ flowId: 'f', variantId, placement, userId, timestamp: Date.now(), event: 'flow_started' });
    const got: Record<string, number> = { control: 0, b: 0 };
    for (let i = 0; i < 40; i++) {
      const { variant, campaignId } = chooseVariant(config, `old${i}`, 'ios');
      expect(campaignId).toBe(id);
      got[variant.id]! += 1;
      // A flow the campaign didn't choose for them (an old cached copy, say) doesn't count.
      await repo.recordEvents([start(`old${i}`, variant.id), start(`old${i}`, variant.id === 'b' ? 'control' : 'b')], 'ios');
      await repo.recordEvents([start(`android${i}`, 'control')], 'android');
    }
    expect((await tests.list())[0]!.variants.map((v) => v.starts)).toEqual([got.control, got.b]);
  });

  it('changes the split of a campaign, and needs a share for each of its flows', async () => {
    const { repo, tests } = await setup();
    const { id } = await tests.start(input);
    const changed = await tests.setShares(id, { control: 25, b: 75 });
    expect(changed.variants.map((v) => v.share)).toEqual([25, 75]);
    expect((await repo.getPlacement(placement))!.campaigns).toEqual([{ id, audience: 'all', shares: { control: 25, b: 75 } }]);
    const refused: Array<Record<string, number>> = [{ control: 25, b: 70 }, { control: 100 }, { control: 0, b: 0 }, { control: 50, c: 50 }, { control: 20, b: 60, nope: 20 }];
    for (const bad of refused) {
      await expect(tests.setShares(id, bad)).rejects.toMatchObject({ status: 400 });
    }
    await tests.end(id);
    await expect(tests.setShares(id, { control: 50, b: 50 })).rejects.toMatchObject({ status: 409 });
  });

  it('lets tests from before campaigns finish the way they worked', async () => {
    const { repo, tests } = await setup();
    const old = await tests.start({ ...input, platform: 'ios' });
    // As U.10 stored it: the test had replaced the split itself.
    const { campaign: _c, order: _o, ...stored } = (await repo.listTests()).find((t) => t.id === old.id)!;
    await repo.saveTest(stored);
    await repo.setCampaigns(placement, []);
    const ios = { control: 50, b: 50 };
    await repo.setTraffic(placement, { shares: { control: 100 }, ios });
    await expect(tests.setPaused(old.id, true)).rejects.toMatchObject({ status: 409 });
    // Starting a campaign next to it doesn't serve it twice.
    await tests.start({ ...input, name: 'New', platform: 'android' });
    expect((await repo.getPlacement(placement))!.campaigns).toHaveLength(1);

    await tests.setTraffic(placement, { shares: { c: 100 }, ios });
    const read = async () => (await tests.list()).find((t) => t.id === old.id)!;
    expect((await read()).endedAt).toBeNull();
    await expect(tests.setTraffic(placement, { shares: { control: 1 } })).rejects.toThrow('add up to 100');
    expect((await read()).endedAt).toBeNull();
    await tests.setTraffic(placement, { shares: { c: 100 } });
    expect(await read()).toMatchObject({ endedBy: 'split_changed', winner: null });
  });

  it('refuses tests that could not work', async () => {
    const { repo, tests } = await setup();
    const status = (patch: Partial<StartTestInput>) => tests.start({ ...input, ...patch }).then(() => 201, (e: { status: number }) => e.status);
    expect(await status({ shares: { control: 0 } })).toBe(400);
    expect(await status({ shares: { control: 50, b: 49 } })).toBe(400);
    expect(await status({ shares: { control: 50, nope: 50 } })).toBe(400);
    expect(await status({ controlId: 'c' })).toBe(400);
    expect(await status({ goal: { type: 'screen', screenId: 'nope' } })).toBe(400);
    expect(await status({ placement: 'none' })).toBe(404);
    expect((await repo.getPlacement(placement))!.variants.map((v) => v.weight)).toEqual([100, 0, 0]);
    expect((await repo.listTests())).toEqual([]);
    expect(await status({})).toBe(201);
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
    expect((await send(`/${test.id}/pause`, {})).status).toBe(401);
    expect((await send(`/${test.id}/pause`, {}, 'k')).status).toBe(200);
    expect((await send(`/${test.id}/resume`, {}, 'k')).status).toBe(200);
    const order = (ids: string[], key = 'k') =>
      app.request(`/v1/studio/placements/${placement}/campaign-order`, { method: 'PUT', headers: { 'Content-Type': 'application/json', 'X-API-Key': key }, body: JSON.stringify({ ids }) });
    expect([(await order([test.id], 'no')).status, (await order([])).status, (await order([test.id])).status]).toEqual([401, 400, 200]);
    // Apps get the campaign's flows.
    const flows = new Set<string>();
    for (let i = 0; i < 30; i++) flows.add((await app.request(`/v1/flows/${placement}?userId=q${i}`)).headers.get('X-Flow-Variant')!);
    expect([...flows].sort()).toEqual(['b', 'control']);
    expect((await send(`/${test.id}/end`, {})).status).toBe(401);
    expect((await send('/nope/end', {}, 'k')).status).toBe(404);
    expect((await send(`/${test.id}/end`, { winner: 'x' }, 'k')).status).toBe(400);
    expect((await send(`/${test.id}/end`, {}, 'k')).status).toBe(200);
    const list = (await (await app.request('/v1/studio/tests', { headers: { 'X-API-Key': 'k' } })).json()) as { tests: object[] };
    expect(list.tests).toHaveLength(1);
  });
});

it('GET /v1/studio/tests/:id/counts gives one audience’s counts', async () => {
  const repo = new InMemoryFlowRepository();
  const { id } = await new FlowTests(repo).start({ ...input, shares: { control: 100 } });
  await repo.recordEvents(people('control', 2, 1, id), 'ios');
  const app = createApiApp({ repo, studioApiKey: 'k', requireAuth: true });
  const get = (test: string, key = 'k') => app.request(`/v1/studio/tests/${test}/counts`, { headers: { 'X-API-Key': key } });
  expect(await (await get(id)).json()).toEqual({
    counts: [
      { variantId: 'control', event: 'flow_started', screenId: '', platform: 'ios', flowVersion: 1, users: 2 },
      { variantId: 'control', event: 'flow_completed', screenId: '', platform: 'ios', flowVersion: 1, users: 1 },
    ],
  });
  expect((await get('nope')).status).toBe(404);
  expect((await get(id, 'nope')).status).toBe(401);
});
