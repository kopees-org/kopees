import { DEMO_FLOW, type Flow } from '@kopees/core';
import { HttpBridgeWorkspaceAdapter, executeMcpTool } from '@kopees/mcp';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { createApiApp } from './app.js';
import { FlowLibrary, MAIN_DRAFT_ID, type FlowLibraryIndex } from './flowLibrary.js';
import { InMemoryFlowRepository } from './store.js';
import { LiveWorkspaceService, type LiveWorkspaceState, type WorkspaceEvent } from './workspace.js';

const flow = (patch: Partial<Flow>): Flow => ({ ...structuredClone(DEMO_FLOW), ...patch });

/** Draft storage that round-trips through JSON, like the Durable Object's. */
function jsonStorage(rows = new Map<string, string>()) {
  const read = <T>(key: string) => (rows.has(key) ? (JSON.parse(rows.get(key)!) as T) : undefined);
  return {
    rows,
    readIndex: () => read<FlowLibraryIndex>('index'),
    writeIndex: (index: FlowLibraryIndex) => void rows.set('index', JSON.stringify(index)),
    readDraft: (id: string) => read<LiveWorkspaceState>(id),
    writeDraft: (id: string, state: LiveWorkspaceState) => void rows.set(id, JSON.stringify(state)),
  };
}

afterEach(() => vi.unstubAllGlobals());

describe('FlowLibrary', () => {
  it('upgrades a single-draft workspace: the draft, its undo history and published flows carry over', async () => {
    const repo = new InMemoryFlowRepository();
    await repo.saveFlow('tour', flow({ placement: 'tour', name: 'Tour' }));
    const old = new LiveWorkspaceService(repo);
    await old.syncFlow(flow({ name: 'Edited before the upgrade' }), { source: 'studio' });
    const saved = JSON.parse(JSON.stringify(old.exportState())) as LiveWorkspaceState;

    const library = new FlowLibrary(repo, new LiveWorkspaceService(repo, undefined, saved), jsonStorage());
    expect((await library.list()).map((d) => [d.name, d.current, d.published?.weight])).toEqual([
      ['Edited before the upgrade', true, 100],
      ['Tour', false, 100],
    ]);
    const { changed, snapshot } = await library.current.undo();
    expect(changed).toBe(true);
    expect(snapshot.flow.name).toBe(DEMO_FLOW.name);
    expect(await repo.listPlacements()).toHaveLength(2);
    expect(await library.list()).toHaveLength(2); // Listing again adds nothing.
  });

  it('gives each flow its own draft and undo history', async () => {
    const library = new FlowLibrary(new InMemoryFlowRepository());
    const { draftId } = await library.create({ name: 'Second' });
    const second = await library.draft(draftId);
    await second.commitFlow({ ...(await second.getSnapshot()).flow, name: 'Second, edited' }, { summary: 'edit' });

    expect((await library.current.getSnapshot()).flow.name).toBe(DEMO_FLOW.name);
    expect((await library.current.undo()).changed).toBe(false);
    expect((await second.undo()).snapshot.flow.name).toBe('Second');
  });

  it('gives new flows and copies their own slot on the placement', async () => {
    const library = new FlowLibrary(new InMemoryFlowRepository());
    const blank = await library.create();
    const copy = await library.create({ copyOf: MAIN_DRAFT_ID });
    const elsewhere = await library.create({ placement: 'tour' });
    expect([blank, copy, elsewhere].map((d) => [d.placement, d.variantId])).toEqual([
      [DEMO_FLOW.placement, 'flow_2'],
      [DEMO_FLOW.placement, 'flow_3'],
      ['tour', 'control'],
    ]);
    expect(copy).toMatchObject({ name: `${DEMO_FLOW.name} copy`, screenCount: DEMO_FLOW.screens.length, published: null });
  });

  it('keeps a flow off another flow’s slot, whatever moves it', async () => {
    const repo = new InMemoryFlowRepository();
    const library = new FlowLibrary(repo);
    await library.current.publishOta((await library.current.getSnapshot()).flow, 'main_onboarding');
    const { draftId } = await library.create({ name: 'B', placement: 'tour' });
    const b = await library.draft(draftId);
    const slots = async () => (await library.list()).map((d) => `${d.placement}/${d.variantId}`).sort();

    // Its placement changes to one where another flow is "control" too.
    await executeMcpTool('update_flow_metadata', { placement: 'main_onboarding' }, b);
    expect(await slots()).toEqual(['main_onboarding/control', 'main_onboarding/flow_2']);
    await b.syncFlow({ ...(await b.getSnapshot()).flow, variantId: 'control' }, { source: 'studio' });
    await b.undo();
    await b.undo();
    await b.redo();
    expect(new Set(await slots()).size).toBe(2);

    // Publishing somewhere else can't replace the flow there either.
    const c = await library.draft((await library.create({ name: 'C', placement: 'other' })).draftId);
    await c.publishOta((await c.getSnapshot()).flow, 'main_onboarding');
    const main = (await repo.listPlacements()).find((p) => p.placement === 'main_onboarding')!;
    expect(main.variants.find((v) => v.id === 'control')?.flow.name).toBe(DEMO_FLOW.name);
    expect(main.variants.some((v) => v.flow.name === 'C')).toBe(true);
  });

  it('separates flows that already share a slot, and the published one keeps it', async () => {
    const repo = new InMemoryFlowRepository();
    const storage = jsonStorage();
    const before = new FlowLibrary(repo, undefined, storage);
    const { draftId } = await before.create({ name: 'B' });
    // As saved before drafts were kept apart: both on "control", and B published last.
    const state = storage.readDraft(draftId)!;
    storage.writeDraft(draftId, { ...state, present: { ...state.present, variantId: 'control' } });
    await repo.saveFlow('main_onboarding', { ...state.present, variantId: 'control' });

    const library = new FlowLibrary(repo, undefined, storage);
    const list = await library.list();
    expect(list.map((d) => [d.name, d.variantId, d.published !== null])).toEqual(
      expect.arrayContaining([
        ['B', 'control', true],
        [DEMO_FLOW.name, 'flow_2', false],
      ]),
    );
    expect(list).toHaveLength(2);
    expect(await library.list()).toEqual(list);
    // An editor that still has the old variant publishes to the flow's own slot.
    const old = flow({ name: 'Edited' });
    expect((await library.inOwnSlot(MAIN_DRAFT_ID, old)).variantId).toBe('flow_2');
  });

  it('publishing a second flow sends it no users, and republishing keeps the share', async () => {
    const repo = new InMemoryFlowRepository();
    const library = new FlowLibrary(repo);
    const { draftId } = await library.create({ name: 'Second' });
    const second = await library.draft(draftId);
    await second.publishOta((await second.getSnapshot()).flow, DEMO_FLOW.placement);
    await library.current.publishOta((await library.current.getSnapshot()).flow, DEMO_FLOW.placement);
    expect((await repo.getPlacement(DEMO_FLOW.placement))!.variants.map((v) => v.weight)).toEqual([100, 0]);
  });

  it('survives a restart, including the current flow, archived flows and undo', async () => {
    const repo = new InMemoryFlowRepository();
    const storage = jsonStorage();
    const before = new FlowLibrary(repo, undefined, storage);
    const kept = await before.create({ name: 'Kept', open: true });
    const hidden = await before.create({ name: 'Hidden' });
    await before.rename(kept.draftId, 'Renamed');
    await before.setArchived(hidden.draftId, true);

    const after = new FlowLibrary(repo, undefined, jsonStorage(storage.rows));
    const list = await after.list();
    expect(list[0]).toMatchObject({ draftId: kept.draftId, name: 'Renamed', current: true });
    expect(list.find((d) => d.archived)?.draftId).toBe(hidden.draftId);
    expect((await after.current.undo()).snapshot.flow.name).toBe('Kept');
  });

  it("won't archive the open flow or one apps are showing, and restores archived ones", async () => {
    const library = new FlowLibrary(new InMemoryFlowRepository());
    await expect(library.setArchived(MAIN_DRAFT_ID, true)).rejects.toThrow('open');
    const { draftId } = await library.create({ open: true });
    await expect(library.setArchived(MAIN_DRAFT_ID, true)).rejects.toThrow('Apps are showing');
    await library.open(MAIN_DRAFT_ID);
    await library.setArchived(draftId, true);
    await expect(library.open(draftId)).rejects.toThrow('archived');
    expect((await library.setArchived(draftId, false)).archived).toBe(false);
  });

  it('moves followers to the opened flow, and stays put during an agent turn', async () => {
    const library = new FlowLibrary(new InMemoryFlowRepository());
    const seen: Array<string | undefined> = [];
    const stop = library.followCurrent((e: WorkspaceEvent) => {
      if (e.type === 'workspace_updated') seen.push(e.snapshot.draftId);
    });
    const { draftId } = await library.create();
    const release = library.hold();
    await expect(library.open(draftId)).rejects.toThrow('agent');
    release();
    await library.open(draftId);
    await library.rename(MAIN_DRAFT_ID, 'Not followed any more');
    await library.rename(draftId, 'Followed');
    expect(seen).toEqual([draftId, draftId]);
    expect(library.getSubscriberCount()).toBe(1);
    stop();
    expect(library.getSubscriberCount()).toBe(0);
  });

  it('tells every client which flow was opened, whichever one it shows', async () => {
    const library = new FlowLibrary(new InMemoryFlowRepository());
    const events: WorkspaceEvent[] = [];
    (await library.draft(MAIN_DRAFT_ID)).subscribe((e) => events.push(e));
    const { draftId } = await library.create({ name: 'Second' });
    await library.open(draftId, 'claude');
    expect(events).toEqual([{ type: 'flow_opened', draftId, name: 'Second', actor: 'claude' }]);
  });

  it('knows when a draft differs from its published version', async () => {
    const library = new FlowLibrary(new InMemoryFlowRepository());
    const changed = async () => (await library.list()).map((d) => d.unpublishedChanges);
    expect(await changed()).toEqual([false]);
    await library.rename(MAIN_DRAFT_ID, 'Edited');
    expect(await changed()).toEqual([true]);
    await library.current.publishOta((await library.current.getSnapshot()).flow, DEMO_FLOW.placement);
    expect(await changed()).toEqual([false]);
  });
});

describe('flow library routes and tools', () => {
  const setup = () => {
    const app = createApiApp({ studioApiKey: 'k', requireAuth: true });
    const call = async (path: string, method = 'GET', body?: unknown) => {
      const res = await app.request(path, {
        method,
        headers: { 'X-API-Key': 'k', 'Content-Type': 'application/json' },
        body: body === undefined ? undefined : JSON.stringify(body),
      });
      return { status: res.status, json: (await res.json()) as any };
    };
    return { app, call };
  };

  it('needs the workspace key', async () => {
    const { app } = setup();
    expect((await app.request('/v1/studio/drafts')).status).toBe(401);
    expect((await app.request('/v1/studio/drafts', { method: 'POST', body: '{}' })).status).toBe(401);
  });

  it('serves the list in pages, and without the flows', async () => {
    const { call } = setup();
    for (const name of ['B', 'C']) await call('/v1/studio/drafts', 'POST', { name });
    const all = (await call('/v1/studio/drafts')).json;
    expect([all.total, all.drafts.length]).toEqual([3, 3]);
    const pages = await Promise.all([0, 2, 4].map(async (offset) => (await call(`/v1/studio/drafts?limit=2&offset=${offset}`)).json));
    expect(pages.map((p) => [p.total, p.drafts.length])).toEqual([[3, 2], [3, 1], [3, 0]]);
    expect(pages.flatMap((p) => p.drafts)).toEqual(all.drafts);
    const names = (await call('/v1/studio/drafts?flows=0')).json.drafts;
    expect(names).toEqual(all.drafts.map(({ flow: _flow, ...rest }: any) => rest));
    for (const query of ['limit=0', 'limit=x', 'offset=-1', 'flows=2']) expect((await call(`/v1/studio/drafts?${query}`)).status).toBe(400);
  });

  it('creates, renames, opens and archives over HTTP', async () => {
    const { call } = setup();
    const created = await call('/v1/studio/drafts', 'POST', { name: 'Second' });
    expect(created.status).toBe(201);
    const path = `/v1/studio/drafts/${created.json.draft.draftId}`;
    expect((await call(path, 'PATCH', { name: 'Renamed' })).json.draft.name).toBe('Renamed');
    expect((await call(`${path}/open`, 'POST')).json.draft.current).toBe(true);
    expect((await call('/v1/workspace')).json.flow.name).toBe('Renamed');
    expect((await call(path, 'PATCH', { archived: true, name: 'No' })).status).toBe(409);
    const { drafts } = (await call('/v1/studio/drafts')).json;
    expect(drafts.map((d: any) => [d.name, d.flow.name])).toEqual([
      ['Renamed', 'Renamed'],
      [DEMO_FLOW.name, DEMO_FLOW.name],
    ]);
    expect((await call(path, 'PATCH', {})).status).toBe(400);
    expect((await call('/v1/studio/drafts', 'POST', { flow: { nope: 1 } })).status).toBe(400);
    expect((await call('/v1/studio/drafts/nope/open', 'POST')).status).toBe(404);
  });

  it('keeps flows in folders, over HTTP and after a restart', async () => {
    const { call } = setup();
    const add = async (body: object) => (await call('/v1/studio/drafts', 'POST', body)).json.draft;
    const first = await add({ name: 'First', folder: ' Brand A ' });
    expect(first.folder).toBe('Brand A');
    // Another spelling joins the same folder, and a copy stays in it.
    const second = await add({ name: 'Second' });
    expect(second.folder).toBeNull();
    const path = `/v1/studio/drafts/${second.draftId}`;
    expect((await call(path, 'PATCH', { folder: 'brand a' })).json.draft.folder).toBe('Brand A');
    expect((await add({ copyOf: second.draftId })).folder).toBe('Brand A');

    const folders = async () => (await call('/v1/studio/drafts')).json.drafts.map((d: any) => d.folder).filter(Boolean);
    expect((await call('/v1/studio/folders/Brand%20A', 'PATCH', { name: 'Brand 50% / B' })).status).toBe(200);
    expect(await folders()).toEqual(Array(3).fill('Brand 50% / B'));
    expect((await call(`/v1/studio/folders/${encodeURIComponent('Brand 50% / B')}`, 'PATCH', { name: 'brand 50% / b' })).status).toBe(200);
    expect(await folders()).toEqual(Array(3).fill('brand 50% / b'));
    expect((await call('/v1/studio/folders/Gone', 'PATCH', { name: 'X' })).status).toBe(404);
    expect((await call(path, 'PATCH', { folder: ' ' })).status).toBe(400);
    expect((await call(path, 'PATCH', { folder: null })).json.draft.folder).toBeNull();
    expect(await folders()).toHaveLength(2);

    const storage = jsonStorage();
    const repo = new InMemoryFlowRepository();
    const kept = await new FlowLibrary(repo, undefined, storage).create({ name: 'Kept', folder: 'Brand A' });
    const after = await new FlowLibrary(repo, undefined, storage).list();
    expect(after.find((d) => d.draftId === kept.draftId)?.folder).toBe('Brand A');
  });

  it('edits the named draft and leaves the current one alone', async () => {
    const { call } = setup();
    const { draftId } = (await call('/v1/studio/drafts', 'POST', {})).json.draft;
    const put = await call(`/v1/workspace?draft=${draftId}`, 'PUT', { flow: flow({ name: 'Named' }) });
    expect(put.json).toMatchObject({ draftId, flow: { name: 'Named' } });
    expect((await call('/v1/workspace')).json).toMatchObject({ draftId: MAIN_DRAFT_ID, flow: { name: DEMO_FLOW.name } });
    expect((await call('/v1/workspace?draft=nope')).status).toBe(404);
  });

  it('lets MCP tools work on a named flow', async () => {
    const { call } = setup();
    const run = async (tool: string, args: object) => (await call('/v1/mcp/execute', 'POST', { tool, args })).json;
    const { draftId } = (await run('create_flow', { name: 'By agent', open: false })).data;
    expect((await run('load_flow_template', { template: 'saas_sprint', draftId })).ok).toBe(true);
    const { flows } = (await run('list_flows', {})).data;
    // The template changes the content, not where the flow is published.
    expect(flows.find((f: any) => f.draftId === draftId)).toMatchObject({ variantId: 'flow_2', placement: DEMO_FLOW.placement });
    expect((await run('get_flow_overview', {})).data).toMatchObject({ draftId: MAIN_DRAFT_ID, name: DEMO_FLOW.name });
    expect((await run('get_flow_overview', { draftId: 'nope' })).error).toContain('nope');
    expect((await run('archive_flow', { draftId })).data.archived).toBe(true);
    expect((await run('list_flows', {})).data.flows).toHaveLength(1);
  });

  it('serves each platform its own split, close to the shares', async () => {
    const { app, call } = setup();
    const path = `/v1/studio/placements/${DEMO_FLOW.placement}`;
    await call(`${path}/publish`, 'POST', flow({ variantId: 'b' }));
    const served = async (headers: Record<string, string>) => {
      const ids = await Promise.all(
        Array.from({ length: 1000 }, async (_, i) =>
          (await app.request(`/v1/flows/${DEMO_FLOW.placement}?userId=user_${i}`, { headers })).headers.get('X-Flow-Variant'),
        ),
      );
      return ids.filter((id) => id === 'b').length / 10;
    };
    expect(await served({ 'X-Kopees-Platform': 'ios 18.2' })).toBe(0); // Published, but nobody gets it yet.

    const set = await call(`${path}/traffic`, 'PUT', { shares: { b: 100 }, ios: { control: 75, b: 25 } });
    expect(set.status).toBe(200);
    const ios = await served({ 'X-Kopees-Platform': 'ios 18.2' });
    expect(ios).toBeGreaterThan(20);
    expect(ios).toBeLessThan(30);
    expect(await served({ 'X-Kopees-Platform': 'android 35' })).toBe(100);
    expect(await served({ 'User-Agent': 'okhttp/4.9' })).toBe(100); // SDKs before 0.4
    expect(await served({})).toBe(100);
    const res = await app.request(`/v1/flows/${DEMO_FLOW.placement}`);
    expect(res.headers.get('Vary')).toContain('X-Kopees-Platform');
  });

  it('needs the key, a valid split and confirm to change traffic', async () => {
    const { app, call } = setup();
    const path = `/v1/studio/placements/${DEMO_FLOW.placement}/traffic`;
    const body = JSON.stringify({ shares: { control: 100 } });
    expect((await app.request(path, { method: 'PUT', body })).status).toBe(401);
    expect((await createApiApp().request(path, { method: 'PUT', body })).status).toBe(401); // Even in dev.
    expect((await call(path, 'PUT', { shares: { control: 60 } })).status).toBe(400);
    expect((await call(path, 'PUT', { shares: { control: 100 }, web: {} })).status).toBe(400);
    expect((await call('/v1/studio/placements/none/traffic', 'PUT', { shares: { a: 100 } })).status).toBe(404);

    const run = async (args: object) => (await call('/v1/mcp/execute', 'POST', { tool: 'set_flow_traffic', args })).json;
    const args = { placement: DEMO_FLOW.placement, shares: { control: 100 } };
    expect((await run({ ...args, confirm: false })).error).toContain('confirm');
    expect((await run({ ...args, confirm: true, ios: { control: 100 } })).ok).toBe(true);
    const { flows } = (await call('/v1/mcp/execute', 'POST', { tool: 'list_flows', args: {} })).json.data;
    expect(flows[0].published).toMatchObject({ weight: 100, platformWeights: { ios: 100 } });
  });

  it('works through the stdio bridge', async () => {
    const { app, call } = setup();
    vi.stubGlobal('fetch', (url: string, init?: RequestInit) => app.request(url.replace('http://api.test', ''), init));
    const adapter = new HttpBridgeWorkspaceAdapter({ apiUrl: 'http://api.test', apiKey: 'k' });
    const run = (tool: string, args: object) => executeMcpTool(tool, args, adapter, { library: adapter.library });
    const { draftId } = (await run('create_flow', { name: 'Bridged', open: false })).data as { draftId: string };
    expect((await run('update_flow_metadata', { draftId, name: 'Bridged edit' })).ok).toBe(true);
    expect((await call(`/v1/workspace?draft=${draftId}`)).json.flow.name).toBe('Bridged edit');
    expect((await call('/v1/workspace')).json.flow.name).toBe(DEMO_FLOW.name);
    expect((await run('get_flow_overview', { draftId: 'nope' })).ok).toBe(false);
    const traffic = { confirm: true, placement: DEMO_FLOW.placement, shares: { control: 100 } };
    expect((await run('set_flow_traffic', traffic)).ok).toBe(true);
    expect((await run('set_flow_traffic', { ...traffic, shares: { control: 1 } })).error).toContain('add up to 100');
    expect(JSON.stringify((await run('list_flows', {})).data)).not.toContain('screens"');

    // Campaigns, through the same bridge.
    const { placement } = DEMO_FLOW;
    await call(`/v1/studio/placements/${placement}/publish`, 'POST', { ...DEMO_FLOW, variantId: 'b' });
    const start = { confirm: true, placement, controlId: 'control', shares: { control: 50, b: 50 } };
    expect((await run('start_campaign', { ...start, name: 'No', confirm: false })).error).toContain('confirm');
    const id = async (name: string, platform: string) =>
      ((await run('start_campaign', { ...start, name, platform })).data as { campaign: { id: string } }).campaign.id;
    const [one, two] = [await id('One', 'all'), await id('Two', 'ios')];
    const list = async () => ((await run('list_campaigns', { placement })).data as { campaigns: Array<Record<string, any>> }).campaigns;
    const update = (args: object) => run('update_campaign', { confirm: true, campaignId: two, ...args });
    expect((await update({ position: 1 })).ok).toBe(true);
    expect((await list()).map((c) => c.id)).toEqual([two, one]);
    expect((await update({ paused: true })).ok).toBe(true);
    expect((await update({ shares: { control: 25, b: 75 } })).ok).toBe(true);
    expect((await list())[0]).toMatchObject({ paused: true, variants: [{ share: 25 }, { share: 75 }] });
    for (const bad of [{}, { paused: false, position: 1 }, { shares: { control: 100 } }, { paused: false, confirm: false }]) expect((await update(bad)).ok).toBe(false);
    expect((await run('end_campaign', { confirm: true, campaignId: two, winner: 'b' })).ok).toBe(true);
    expect((await list()).map((c) => [c.name, Boolean(c.endedAt)])).toEqual([['One', false], ['Two', true]]);
  });

  it('refuses a draftId on a connection with one flow', async () => {
    const live = new LiveWorkspaceService(new InMemoryFlowRepository());
    expect((await executeMcpTool('remove_screen', { draftId: 'x', screenId: 'y' }, live)).error).toContain('one flow');
    expect((await executeMcpTool('list_flows', {}, live)).ok).toBe(false);
  });
});
