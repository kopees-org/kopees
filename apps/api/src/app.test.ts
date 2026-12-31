import { describe, expect, it } from 'vitest';
import { BlockSchema, DEMO_FLOW } from '@kopees/core';
import { createApiApp } from './app.js';
import { InMemoryFlowRepository } from './store.js';
import { LiveWorkspaceService } from './workspace.js';

describe('@kopees/api', () => {
  it('delivers flow with ETag and responds 304 on matching If-None-Match', async () => {
    const app = createApiApp({ studioApiKey: 'test_secret' });

    const res1 = await app.request('/v1/flows/main_onboarding?userId=u_1');
    expect(res1.status).toBe(200);
    const etag = res1.headers.get('ETag');
    expect(etag).toBeTruthy();

    const body = (await res1.json()) as { flow: { id: string } };
    expect(body.flow.id).toBe(DEMO_FLOW.id);

    const res2 = await app.request('/v1/flows/main_onboarding?userId=u_1', {
      headers: { 'If-None-Match': etag! },
    });
    expect(res2.status).toBe(304);
  });

  it('rejects unauthorized publish and accepts valid authenticated publish', async () => {
    const app = createApiApp({ studioApiKey: 'test_secret' });

    const unauth = await app.request('/v1/studio/placements/main_onboarding/publish', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(DEMO_FLOW),
    });
    expect(unauth.status).toBe(401);

    const updatedFlow = { ...DEMO_FLOW, name: 'Updated OTA Flow' };
    const auth = await app.request('/v1/studio/placements/main_onboarding/publish', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'X-API-Key': 'test_secret',
      },
      body: JSON.stringify(updatedFlow),
    });
    expect(auth.status).toBe(200);

    const fetched = await app.request('/v1/flows/main_onboarding?userId=u_1');
    const json = (await fetched.json()) as { flow: { name: string; version: number } };
    expect(json.flow.name).toBe('Updated OTA Flow');
    expect(json.flow.version).toBe(2);

    // Reject publishing a broken/disconnected flow with HTTP 400
    const brokenFlow = structuredClone(DEMO_FLOW);
    brokenFlow.screens[0]!.next = [];
    brokenFlow.screens[0]!.disconnected = true;
    const brokenRes = await app.request('/v1/studio/placements/main_onboarding/publish', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'X-API-Key': 'test_secret',
      },
      body: JSON.stringify(brokenFlow),
    });
    expect(brokenRes.status).toBe(400);
    const brokenJson = (await brokenRes.json()) as { graphIssues?: Array<{ code: string }> };
    expect(brokenJson.graphIssues?.some((i) => i.code === 'disconnected_screen')).toBe(true);

    // A template's sample reviews can't go live
    const sampleFlow = structuredClone(DEMO_FLOW);
    sampleFlow.screens[0]!.blocks.push(BlockSchema.parse({ id: 'reviews', type: 'social_proof', sample: true, testimonials: [{ author: 'Sample: Mia', quote: 'Lovely.' }] }));
    const sampleRes = await app.request('/v1/studio/placements/main_onboarding/publish', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'X-API-Key': 'test_secret' },
      body: JSON.stringify(sampleFlow),
    });
    expect(sampleRes.status).toBe(400);
    expect(((await sampleRes.json()) as { graphIssues?: Array<{ code: string }> }).graphIssues?.map((i) => i.code)).toEqual(['sample_reviews']);

    // Nor can an answer key that JavaScript uses itself
    const reservedFlow = structuredClone(DEMO_FLOW);
    const quiz = reservedFlow.screens.flatMap((s) => s.blocks).find((b) => b.type === 'quiz_single');
    if (quiz?.type === 'quiz_single') quiz.answerKey = 'constructor';
    const reservedRes = await app.request('/v1/studio/placements/main_onboarding/publish', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'X-API-Key': 'test_secret' },
      body: JSON.stringify(reservedFlow),
    });
    expect(reservedRes.status).toBe(400);
    expect(((await reservedRes.json()) as { graphIssues?: Array<{ code: string }> }).graphIssues?.map((i) => i.code)).toEqual(['reserved_key']);
  });

  it('ingests analytics events and computes funnel metrics', async () => {
    const app = createApiApp();
    const now = Date.now();

    const ingest = await app.request('/v1/events', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        events: [
          {
            event: 'flow_started',
            flowId: DEMO_FLOW.id,
            variantId: 'control',
            placement: 'main_onboarding',
            userId: 'u_1',
            timestamp: now,
          },
          {
            event: 'screen_viewed',
            flowId: DEMO_FLOW.id,
            variantId: 'control',
            placement: 'main_onboarding',
            screenId: 'welcome',
            userId: 'u_1',
            timestamp: now + 100,
          },
          {
            event: 'flow_completed',
            flowId: DEMO_FLOW.id,
            variantId: 'control',
            placement: 'main_onboarding',
            userId: 'u_1',
            timestamp: now + 200,
          },
        ],
      }),
    });
    expect(ingest.status).toBe(202);

    const funnelRes = await app.request('/v1/studio/analytics/main_onboarding');
    const funnel = (await funnelRes.json()) as {
      variants: Array<{ starts: number; completions: number; completionRate: number }>;
    };
    expect(funnel.variants[0]?.starts).toBe(1);
    expect(funnel.variants[0]?.completions).toBe(1);
    expect(funnel.variants[0]?.completionRate).toBe(100);
  });

  it('serves Streamable HTTP MCP JSON-RPC at /mcp and updates the live workspace', async () => {
    const app = createApiApp({ studioApiKey: 'test_secret' });

    // Discovery GET /mcp
    const infoRes = await app.request('/mcp');
    expect(infoRes.status).toBe(200);
    const info = (await infoRes.json()) as { name: string; toolCount: number };
    expect(info.name).toBe('kopees');
    expect(info.toolCount).toBe(48);

    // MCP JSON-RPC tools/list
    const listRes = await app.request('/mcp', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Accept: 'application/json, text/event-stream',
        'X-MCP-Client': 'claude-code',
      },
      body: JSON.stringify({
        jsonrpc: '2.0',
        id: 1,
        method: 'tools/list',
        params: {},
      }),
    });
    expect(listRes.status).toBe(200);
    const listJson = (await listRes.json()) as { result: { tools: Array<{ name: string }> } };
    expect(listJson.result.tools.length).toBe(48);

    // MCP JSON-RPC tools/call mutating the live workspace theme
    const callRes = await app.request('/mcp', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Accept: 'application/json, text/event-stream',
        'X-MCP-Client': 'google-antigravity',
      },
      body: JSON.stringify({
        jsonrpc: '2.0',
        id: 2,
        method: 'tools/call',
        params: {
          name: 'apply_theme_preset',
          arguments: { preset: 'framer_spotlight' },
        },
      }),
    });
    expect(callRes.status).toBe(200);

    // Verify /v1/workspace reflects the live MCP mutation & activity log
    const wsRes = await app.request('/v1/workspace');
    expect(wsRes.status).toBe(200);
    const ws = (await wsRes.json()) as {
      flow: { theme: { accent: string; cardEffect: string } };
      activity: Array<{ tool: string; actor: string; ok: boolean }>;
    };
    expect(ws.flow.theme.accent).toBe('#0099FF');
    expect(ws.flow.theme.cardEffect).toBe('glass');
    expect(ws.activity[0]?.tool).toBe('apply_theme_preset');
    expect(ws.activity[0]?.actor).toBe('google-antigravity');
    expect(ws.activity[0]?.ok).toBe(true);
  });

  it('requires the workspace key on private routes when requireAuth is on, keeping SDK routes public', async () => {
    const app = createApiApp({ studioApiKey: 'prod_secret', requireAuth: true });

    expect((await app.request('/health')).status).toBe(200);
    expect((await app.request('/v1/flows/main_onboarding?userId=u_1')).status).toBe(200);
    const events = await app.request('/v1/events', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ events: [] }),
    });
    expect(events.status).not.toBe(401);

    expect((await app.request('/v1/workspace')).status).toBe(401);
    expect((await app.request('/mcp')).status).toBe(401);
    expect((await app.request('/v1/studio/placements')).status).toBe(401);
    expect((await app.request('/v1/workspace', { headers: { 'X-API-Key': 'wrong' } })).status).toBe(401);

    expect((await app.request('/v1/workspace', { headers: { 'X-API-Key': 'prod_secret' } })).status).toBe(200);
    expect((await app.request('/mcp', { headers: { Authorization: 'Bearer prod_secret' } })).status).toBe(200);
    // EventSource cannot set headers, so the SSE stream accepts ?key=
    const sse = await app.request('/v1/workspace/events?key=prod_secret');
    expect(sse.status).toBe(200);
    await sse.body?.cancel();
  });

  it('round-trips repository and workspace state for Durable Object persistence', async () => {
    const repo = new InMemoryFlowRepository();
    const workspace = new LiveWorkspaceService(repo);
    const app = createApiApp({ repo, workspace, studioApiKey: 'k' });

    await app.request('/v1/studio/placements/main_onboarding/publish', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'X-API-Key': 'k' },
      body: JSON.stringify({ ...DEMO_FLOW, name: 'Persisted Flow' }),
    });
    await workspace.syncFlow({ ...DEMO_FLOW, name: 'Draft Edit' }, { source: 'studio' });

    const restoredRepo = new InMemoryFlowRepository(structuredClone(repo.exportState()));
    const restoredWs = new LiveWorkspaceService(restoredRepo, DEMO_FLOW, structuredClone(workspace.exportState()));
    const restoredApp = createApiApp({ repo: restoredRepo, workspace: restoredWs, studioApiKey: 'k' });

    const flowRes = await restoredApp.request('/v1/flows/main_onboarding?userId=u_1');
    const flowJson = (await flowRes.json()) as { flow: { name: string; version: number } };
    expect(flowJson.flow.name).toBe('Persisted Flow');
    expect(flowJson.flow.version).toBe(2);

    const snap = await restoredWs.getSnapshot();
    expect(snap.flow.name).toBe('Draft Edit');
    expect(snap.canUndo).toBe(true);
  });
});

/**
 * Public API contract: apps already in the App Store / Play Store call these routes.
 * If one of these tests fails, a change would break shipped apps. Don't "fix" the test;
 * keep the old behavior or open a Proposal issue.
 */
describe('@kopees/api public contract (shipped SDKs depend on this)', () => {
  it('GET /v1/flows/:placement returns { flow } with ETag, X-Flow-Version and cache headers', async () => {
    const app = createApiApp({ studioApiKey: 'test_secret', requireAuth: true });
    const res = await app.request('/v1/flows/main_onboarding?userId=u_contract&schemaVersion=1');
    expect(res.status).toBe(200);
    expect(res.headers.get('ETag')).toMatch(/^W\/".+"$/);
    expect(res.headers.get('X-Flow-Version')).toBeTruthy();
    expect(res.headers.get('Cache-Control')).toContain('max-age');
    const body = (await res.json()) as { flow: { id: string; screens: unknown[] } };
    expect(body.flow.id).toBe(DEMO_FLOW.id);
    expect(Array.isArray(body.flow.screens)).toBe(true);
  });

  it('is public: no workspace key needed even when auth is required', async () => {
    const app = createApiApp({ studioApiKey: 'test_secret', requireAuth: true });
    expect((await app.request('/v1/flows/main_onboarding')).status).toBe(200);
    expect((await app.request('/health')).status).toBe(200);
  });

  it('assigns the same A/B variant to the same user every time', async () => {
    const app = createApiApp();
    const a = await app.request('/v1/flows/main_onboarding?userId=u_sticky');
    const b = await app.request('/v1/flows/main_onboarding?userId=u_sticky');
    expect(a.headers.get('ETag')).toBe(b.headers.get('ETag'));
  });

  it('answers 426 when the flow is newer than the SDK understands, so old apps use their fallback', async () => {
    const repo = new InMemoryFlowRepository();
    await repo.saveFlow('future', { ...DEMO_FLOW, placement: 'future', schemaVersion: 99 });
    const app = createApiApp({ repo });
    const res = await app.request('/v1/flows/future?userId=u_old&schemaVersion=1');
    expect(res.status).toBe(426);
    const body = (await res.json()) as { requiredSchemaVersion: number };
    expect(body.requiredSchemaVersion).toBe(99);
  });

  it('returns 404 for an unknown placement', async () => {
    const app = createApiApp();
    expect((await app.request('/v1/flows/does_not_exist')).status).toBe(404);
  });

  it('POST /v1/events accepts a valid batch with 202 and rejects malformed JSON with 400', async () => {
    const app = createApiApp({ studioApiKey: 'test_secret', requireAuth: true });
    const ok = await app.request('/v1/events', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        events: [
          {
            event: 'flow_started',
            flowId: DEMO_FLOW.id,
            variantId: 'control',
            placement: 'main_onboarding',
            userId: 'u_contract',
            timestamp: Date.now(),
          },
        ],
      }),
    });
    expect(ok.status).toBe(202);
    expect(((await ok.json()) as { accepted: number }).accepted).toBe(1);
    const bad = await app.request('/v1/events', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: '{not json',
    });
    expect(bad.status).toBe(400);
  });
});
