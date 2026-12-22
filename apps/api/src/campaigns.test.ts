import { describe, expect, it } from 'vitest';
import { DEMO_FLOW, chooseVariant } from '@kopees/core';
import { createApiApp } from './app.js';
import { CampaignError, Campaigns, defaultCampaignName } from './campaigns.js';
import { openMigratedNodeSqlite } from './db/nodeSqlite.js';
import { SqlFlowRepository } from './db/sqlRepository.js';
import { FlowLibrary } from './flowLibrary.js';
import { FlowTests } from './flowTests.js';
import { InMemoryFlowRepository, type FlowRepository } from './store.js';

const { placement } = DEMO_FLOW;

/** `reopen` is what a restart sees: the same data, and none of the drafts kept in memory. */
const implementations: Array<[string, () => Promise<{ repo: FlowRepository; reopen: () => Promise<FlowRepository> }>]> = [
  [
    'memory',
    async () => {
      const repo = new InMemoryFlowRepository();
      return { repo, reopen: async () => new InMemoryFlowRepository(structuredClone(repo.exportState())) };
    },
  ],
  [
    'SQLite',
    async () => {
      const db = await openMigratedNodeSqlite(':memory:');
      const open = () => SqlFlowRepository.open(db, 'default', { seedDemo: true });
      return { repo: await open(), reopen: open };
    },
  ],
];

describe.each(implementations)('Campaigns (%s)', (_name, create) => {
  async function setup() {
    const { repo, reopen } = await create();
    const library = new FlowLibrary(repo);
    return { repo, reopen, library, campaigns: library.overview };
  }
  const start = (library: FlowLibrary, shares: Record<string, number>, platform: 'all' | 'ios' = 'all') =>
    library.tests.start({ name: 'Test', placement, platform, goal: { type: 'completed' }, controlId: Object.keys(shares)[0]!, shares });

  it('names every placement, and creates, renames and deletes campaigns', async () => {
    const { repo, reopen, campaigns } = await setup();
    expect((await campaigns.list()).map((c) => [c.placement, c.name, c.flows.length])).toEqual([[placement, 'Main onboarding', 1]]);
    await campaigns.create({ placement: 'tour', name: 'Feature tour' });
    await campaigns.rename(placement, 'Welcome');
    await expect(campaigns.create({ placement, name: 'Again' })).rejects.toThrow(CampaignError);
    await expect(campaigns.create({ placement: 'tour', name: 'Again' })).rejects.toThrow('already has a campaign');
    const again = await reopen();
    expect((await new Campaigns(again, new FlowTests(again)).list()).map((c) => c.name)).toEqual(['Feature tour', 'Welcome']);
    await expect(campaigns.remove(placement)).rejects.toThrow('has flows');
    await campaigns.remove('tour');
    await expect(campaigns.remove('tour')).rejects.toThrow('not found');
    // An empty campaign serves nothing.
    expect(await repo.getPlacement('tour')).toBeUndefined();
  });

  it('uses one flow on two placements, and publishes to both', async () => {
    const { repo, library } = await setup();
    const before = await repo.getPlacement(placement);
    const { variantId } = await library.addToPlacement('main', 'tour');
    expect(await repo.getPlacement(placement)).toEqual(before);
    expect((await repo.getPlacement('tour'))!.variants).toMatchObject([{ id: variantId, weight: 100, flow: { placement: 'tour', variantId } }]);
    // Repeating it changes nothing.
    expect((await library.addToPlacement('main', 'tour')).variantId).toBe(variantId);
    expect((await repo.getPlacement('tour'))!.variants[0]!.flow.version).toBe(1);

    await library.current.publishOta({ ...DEMO_FLOW, name: 'New name' }, placement);
    for (const p of [placement, 'tour']) expect((await repo.getPlacement(p))!.variants[0]!.flow.name).toBe('New name');
    const [main] = await library.list();
    expect(main).toMatchObject({ unpublishedChanges: false, uses: [{ placement, live: true }, { placement: 'tour', live: true }] });
  });

  it('keeps a linked flow one flow after a restart', async () => {
    const { library, reopen } = await setup();
    await library.addToPlacement('main', 'tour');
    const again = new FlowLibrary(await reopen());
    expect(await again.list()).toHaveLength(1);
    // Another draft can't take the linked variant.
    const other = await again.create({ name: 'Other', placement: 'tour' });
    expect(other.variantId).not.toBe('control');
  });

  it('gives a second flow no users, and moves one that was never published', async () => {
    const { repo, library } = await setup();
    const draft = await library.create({ name: 'Short', copyOf: 'main', placement: 'elsewhere' });
    const { variantId } = await library.addToPlacement(draft.draftId, placement);
    expect((await repo.getPlacement(placement))!.variants.map((v) => [v.id, v.weight])).toEqual([['control', 100], [variantId, 0]]);
    expect(await repo.getPlacement('elsewhere')).toBeUndefined();
    expect((await library.list()).find((d) => d.draftId === draft.draftId)).toMatchObject({ placement, uses: [{ placement, variantId, live: false }] });
  });

  it('refuses a flow that isn’t ready, or is archived', async () => {
    const { library } = await setup();
    const screen = { ...DEMO_FLOW.screens[0]!, next: [{ target: 'nowhere' }] };
    const broken = await library.create({ name: 'Broken', flow: { ...DEMO_FLOW, screens: [screen], entryScreenId: screen.id } });
    await expect(library.addToPlacement(broken.draftId, placement)).rejects.toThrow('can’t be published yet');
    await library.setArchived(broken.draftId, true);
    await expect(library.addToPlacement(broken.draftId, placement)).rejects.toThrow('archived');
  });

  it('won’t archive a flow another placement shows', async () => {
    const { repo, library } = await setup();
    const draft = await library.create({ name: 'Short', copyOf: 'main' });
    await library.addToPlacement(draft.draftId, placement);
    await library.addToPlacement(draft.draftId, 'tour');
    await expect(library.setArchived(draft.draftId, true)).rejects.toThrow('Apps are showing this flow');
    expect(await repo.getPlacement('tour')).toBeDefined();
  });

  it('serves an audience with one flow, and never names a winner for it', async () => {
    const { repo, library } = await setup();
    const { variantId } = await library.addToPlacement((await library.create({ name: 'iPhone', copyOf: 'main' })).draftId, placement);
    const test = await start(library, { [variantId]: 100 }, 'ios');
    expect(test.verdict).toEqual({ status: 'collecting', variantId: null });
    const config = (await repo.getPlacement(placement))!;
    expect(chooseVariant(config, 'u1', 'ios')).toMatchObject({ variant: { id: variantId }, campaignId: test.id });
    expect(chooseVariant(config, 'u1', 'android')).toMatchObject({ variant: { id: 'control' }, campaignId: null });
  });

  it('adds a flow to an audience, stops one, and renames it', async () => {
    const { repo, library, campaigns } = await setup();
    const { variantId } = await library.addToPlacement((await library.create({ name: 'Short', copyOf: 'main' })).draftId, placement);
    const test = await start(library, { control: 100 });
    await expect(library.tests.setShares(test.id, { [variantId]: 100 })).rejects.toThrow('Send a share for');
    await expect(library.tests.setShares(test.id, { control: 0, [variantId]: 0 })).rejects.toThrow('add up to 100');
    const joined = await library.tests.setShares(test.id, { control: 40, [variantId]: 60 });
    expect(joined.variants.map((v) => [v.id, v.share])).toEqual([['control', 40], [variantId, 60]]);
    await library.tests.setShares(test.id, { control: 0, [variantId]: 100 });
    expect((await repo.getPlacement(placement))!.campaigns).toEqual([{ id: test.id, audience: 'all', shares: { [variantId]: 100 } }]);
    await library.tests.rename(test.id, 'Renamed');
    expect((await campaigns.list())[0]!.audiences).toMatchObject([{ name: 'Renamed', variants: [{ share: 0 }, { share: 100 }] }]);
    await library.tests.end(test.id);
    expect((await campaigns.list())[0]).toMatchObject({ audiences: [], ended: [{ name: 'Renamed' }] });
  });
});

describe('/v1/studio/campaigns', () => {
  const app = createApiApp();
  const send = (path: string, method: string, body?: object, key = 'dev_studio_key') =>
    app.request(path, { method, headers: { 'Content-Type': 'application/json', 'X-API-Key': key }, ...(body ? { body: JSON.stringify(body) } : {}) });

  it('creates a campaign, adds a flow and serves it', async () => {
    expect((await send('/v1/studio/campaigns', 'POST', { name: 'Tour', placement: 'bad name' })).status).toBe(400);
    expect((await send('/v1/studio/campaigns', 'POST', { name: 'Tour', placement: 'tour' }, 'wrong')).status).toBe(401);
    expect((await send('/v1/studio/campaigns', 'POST', { name: 'Tour', placement: 'tour' })).status).toBe(201);
    expect((await send('/v1/studio/campaigns', 'POST', { name: 'Tour', placement: 'tour' })).status).toBe(409);
    expect((await app.request('/v1/flows/tour')).status).toBe(404);
    expect((await send('/v1/studio/campaigns/tour/flows', 'POST', { draftId: 'nope' })).status).toBe(404);
    expect((await send('/v1/studio/campaigns/tour/flows', 'POST', { draftId: 'main' })).status).toBe(200);
    expect((await app.request('/v1/flows/tour')).status).toBe(200);
    expect((await send('/v1/studio/campaigns/tour', 'PATCH', { name: 'App tour' })).status).toBe(200);
    expect((await send('/v1/studio/campaigns/tour', 'DELETE')).status).toBe(409);
    const { campaigns } = (await (await send('/v1/studio/campaigns', 'GET')).json()) as { campaigns: Array<{ name: string }> };
    expect(campaigns.map((c) => c.name)).toEqual(['App tour', 'Main onboarding']);
  });

  it('publishes a draft to every campaign that uses it', async () => {
    const res = await send(`/v1/studio/placements/${placement}/publish?draft=main`, 'POST', { ...DEMO_FLOW, name: 'Everywhere' });
    expect(res.status).toBe(200);
    expect(await (await app.request('/v1/flows/tour')).json()).toMatchObject({ flow: { name: 'Everywhere' } });
  });
});

it('makes a readable name from a placement', () => {
  expect(['main_onboarding', 'feature-tour.v2', '_'].map(defaultCampaignName)).toEqual(['Main onboarding', 'Feature tour v2', '_']);
});
