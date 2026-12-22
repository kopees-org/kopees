import { describe, expect, it } from 'vitest';
import { DEMO_FLOW } from '@kopees/core';
import { createApiApp } from './app.js';
import { InMemoryFlowRepository } from './store.js';

const { placement } = DEMO_FLOW;
const PEOPLE = Array.from({ length: 100 }, (_, i) => `u${i}`);

async function setup() {
  const repo = new InMemoryFlowRepository();
  for (const variantId of ['b', 'b-v2', 'c']) await repo.saveFlow(placement, { ...DEMO_FLOW, variantId });
  const app = createApiApp({ repo });
  /** What each person's phone cached: the ETag, as every released SDK keeps it. */
  const cache = new Map<string, string>();
  const got = new Map<string, string>();
  const open = async (people = PEOPLE) => {
    for (const userId of people) {
      const etag = cache.get(userId);
      const res = await app.request(`/v1/flows/${placement}?userId=${userId}`, { headers: etag ? { 'If-None-Match': etag } : {} });
      cache.set(userId, res.headers.get('ETag')!);
      got.set(userId, res.headers.get('X-Flow-Variant')!);
    }
    return new Map(got);
  };
  const count = (flows: Map<string, string>, id: string) => [...flows.values()].filter((v) => v === id).length;
  return { repo, open, count, cache };
}
const rule = (shares: Record<string, number>, id = 'camp_1') => ({ id, audience: 'all' as const, shares });

describe('people keep their flow', () => {
  it('when the split changes from 50/50 to 25/75, and new people get the new split', async () => {
    const { repo, open, count } = await setup();
    await repo.setTraffic(placement, { shares: { control: 50, b: 50 } });
    const before = await open();
    await repo.setTraffic(placement, { shares: { control: 25, b: 75 } });
    expect(await open()).toEqual(before);
    const fresh = Array.from({ length: 300 }, (_, i) => `new${i}`);
    const all = await open(fresh);
    const share = count(new Map(fresh.map((u) => [u, all.get(u)!])), 'b') / 300;
    expect(share).toBeGreaterThan(0.65);
    expect(share).toBeLessThan(0.85);
  });

  it('inside a campaign, and across a new version of the flow', async () => {
    const { repo, open } = await setup();
    await repo.setCampaigns(placement, [rule({ control: 50, b: 50 })]);
    const before = await open();
    await repo.setCampaigns(placement, [rule({ control: 25, b: 75 })]);
    await repo.saveFlow(placement, { ...DEMO_FLOW, variantId: 'b' });
    expect(await open()).toEqual(before);
  });

  it('until their flow gets no users, or another campaign takes them', async () => {
    const { repo, open, count } = await setup();
    await repo.setTraffic(placement, { shares: { control: 50, b: 50 } });
    await open();
    await repo.setTraffic(placement, { shares: { b: 100 } });
    expect(count(await open(), 'b')).toBe(100);
    // Being in b before the campaign doesn't put everyone in b during it.
    await repo.setCampaigns(placement, [rule({ b: 50, c: 50 })]);
    const during = count(await open(), 'b');
    expect(during).toBeGreaterThan(30);
    expect(during).toBeLessThan(70);
  });

  it('and is not confused by similar names or odd headers', async () => {
    const { repo, open, cache, count } = await setup();
    await repo.setTraffic(placement, { shares: { b: 50, 'b-v2': 50 } });
    const before = await open();
    await repo.setTraffic(placement, { shares: { b: 1, 'b-v2': 99 } });
    expect(await open()).toEqual(before);
    for (const u of PEOPLE) cache.set(u, `W/"${placement}-c-v1"`);
    expect(count(await open(), 'c')).toBe(0);
    for (const u of PEOPLE) cache.set(u, '*');
    expect((await open()).size).toBe(100);
  });
});
