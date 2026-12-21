import Anthropic from '@anthropic-ai/sdk';
import { describe, expect, it } from 'vitest';
import { DEMO_FLOW } from '@kopees/core';
import { createApiApp } from '../app.js';
import { openMigratedNodeSqlite } from '../db/nodeSqlite.js';
import { InMemoryKeyStore } from '../keys.js';
import { inMemoryWorkspaceRepo } from '../tenancy.js';
import { InMemoryFlowRepository } from '../store.js';
import { LiveWorkspaceService } from '../workspace.js';
import {
  AGENT_EXCLUDED_TOOLS,
  AGENT_SYSTEM_PROMPT,
  DEFAULT_AGENT_DAILY_LIMIT,
  InMemoryAgentUsageStore,
  SqlAgentUsageStore,
  agentFromEnv,
  buildAgentTools,
  normalizeHistory,
  parseDailyLimit,
  runAgentTurn,
  type AgentEvent,
  type AgentModel,
  type AgentModelRequest,
  type AgentServices,
} from './index.js';

type Block = Anthropic.Beta.BetaContentBlock;

function message(content: unknown[], stopReason: string, usage = { input_tokens: 100, output_tokens: 20 }) {
  return {
    id: `msg_${Math.random().toString(36).slice(2)}`,
    type: 'message',
    role: 'assistant',
    model: 'scripted',
    content: content as Block[],
    stop_reason: stopReason,
    stop_sequence: null,
    usage: { cache_read_input_tokens: 0, cache_creation_input_tokens: 0, ...usage },
  } as unknown as Anthropic.Beta.BetaMessage;
}

const text = (t: string) => ({ type: 'text', text: t, citations: null });
const toolUse = (id: string, name: string, input: unknown) => ({ type: 'tool_use', id, name, input });

type Step = (request: AgentModelRequest, onText: (delta: string) => void) => Promise<Anthropic.Beta.BetaMessage>;

/** A model that plays back scripted responses and records every request it got. */
function scriptedModel(steps: Step[]): AgentModel & { requests: AgentModelRequest[] } {
  const requests: AgentModelRequest[] = [];
  let index = 0;
  return {
    id: 'scripted-model',
    requests,
    async respond(request, onText) {
      // Copy: the loop keeps appending to the same array.
      requests.push({ ...request, messages: [...request.messages] });
      const step = steps[index++];
      if (!step) throw new Error('Script ran out of steps');
      return step(request, onText);
    },
  };
}

const reply = (t: string): Step => async (_req, onText) => {
  onText(t);
  return message([text(t)], 'end_turn');
};

function newWorkspace() {
  return new LiveWorkspaceService(new InMemoryFlowRepository());
}

async function run(model: AgentModel, workspace = newWorkspace(), extra: Partial<Parameters<typeof runAgentTurn>[0]> = {}) {
  const events: AgentEvent[] = [];
  const done = await runAgentTurn({ model, workspace, message: 'Rename the flow', emit: (e) => void events.push(e), ...extra });
  return { events, done, workspace };
}

describe('agent tools', () => {
  it('exposes the MCP tools except publish, undo and redo, sorted, as streaming JSON-schema tools', () => {
    const tools = buildAgentTools();
    const names = tools.map((t) => t.name);
    for (const excluded of AGENT_EXCLUDED_TOOLS) expect(names).not.toContain(excluded);
    expect(names).toContain('update_flow_metadata');
    expect(names).toEqual([...names].sort((a, b) => a.localeCompare(b)));
    for (const tool of tools) {
      expect(tool.input_schema.type).toBe('object');
      expect(tool.input_schema).not.toHaveProperty('$schema');
      expect(tool.eager_input_streaming).toBe(true);
    }
    // Byte-identical on every build, so the cached prefix stays valid.
    expect(JSON.stringify(buildAgentTools())).toBe(JSON.stringify(tools));
  });

  it('keeps the system prompt free of per-request data and paywall features', () => {
    expect(AGENT_SYSTEM_PROMPT).not.toMatch(/\d{4}-\d{2}-\d{2}/);
    expect(AGENT_SYSTEM_PROMPT).toMatch(/onboarding only/i);
  });
});

describe('runAgentTurn', () => {
  it('edits the draft through MCP tools, streams events, and collapses the turn into one undo step', async () => {
    const model = scriptedModel([
      async (_req, onText) => {
        onText('Renaming. ');
        return message(
          [
            text('Renaming. '),
            toolUse('tu_1', 'update_flow_metadata', { name: 'First name' }),
            toolUse('tu_2', 'update_flow_metadata', { name: 'Agent Flow' }),
          ],
          'tool_use',
        );
      },
      reply('Renamed the flow to "Agent Flow".'),
    ]);
    const workspace = newWorkspace();
    const before = await workspace.getSnapshot();

    const { events, done } = await run(model, workspace);

    expect(events.filter((e) => e.type === 'tool_call').map((e) => e.type === 'tool_call' && e.name)).toEqual([
      'update_flow_metadata',
      'update_flow_metadata',
    ]);
    expect(events.filter((e) => e.type === 'tool_result').every((e) => e.type === 'tool_result' && e.ok)).toBe(true);
    expect(events.filter((e) => e.type === 'text').map((e) => e.type === 'text' && e.delta).join('')).toBe(
      'Renaming. Renamed the flow to "Agent Flow".',
    );
    expect(done).toMatchObject({ stopReason: 'end_turn', toolCalls: 2, changed: true });
    expect(done.usage).toMatchObject({ inputTokens: 200, outputTokens: 40 });
    expect(events.at(-1)).toEqual(done);

    const after = await workspace.getSnapshot();
    expect(after.flow.name).toBe('Agent Flow');
    // Two edits, one undo step.
    expect(after.historyDepth).toBe(before.historyDepth + 1);
    await workspace.undo('studio');
    expect((await workspace.getSnapshot()).flow.name).toBe(before.flow.name);
  });

  it('sends the same system prompt and tools every call, history as plain text, and the Studio context', async () => {
    const model = scriptedModel([
      async () => message([toolUse('tu_1', 'get_flow_overview', {})], 'tool_use'),
      reply('Done.'),
    ]);
    await run(model, newWorkspace(), {
      history: [
        { role: 'assistant', text: 'Hi! (a leading assistant message is dropped)' },
        { role: 'user', text: 'Earlier question' },
        { role: 'assistant', text: 'Earlier answer' },
      ],
    });
    const [first, second] = model.requests;
    expect(first!.system).toBe(second!.system);
    expect(first!.tools).toBe(second!.tools);
    expect(first!.messages.slice(0, 2)).toEqual([
      { role: 'user', content: 'Earlier question' },
      { role: 'assistant', content: 'Earlier answer' },
    ]);
    const current = first!.messages[2]!;
    expect(current.role).toBe('user');
    expect(String(current.content)).toContain('<studio_context>');
    expect(String(current.content)).toContain(DEMO_FLOW.name);
    // The second call replays the first (append-only): same prefix, then the tool round.
    expect(second!.messages.slice(0, 3)).toEqual(first!.messages);
    expect(second!.messages).toHaveLength(5);
  });

  it('refuses excluded tools such as publish_flow_ota and tells the model', async () => {
    const model = scriptedModel([
      async () => message([toolUse('tu_1', 'publish_flow_ota', { placement: 'main_onboarding', confirm: true })], 'tool_use'),
      reply('I cannot publish; press Publish in Studio.'),
    ]);
    const workspace = newWorkspace();
    const published = await workspace.listPlacements();
    const { events, done } = await run(model, workspace);

    const result = events.find((e) => e.type === 'tool_result');
    expect(result).toMatchObject({ ok: false, name: 'publish_flow_ota' });
    const toolResults = model.requests[1]!.messages.at(-1)!.content as Anthropic.Beta.BetaToolResultBlockParam[];
    expect(toolResults[0]).toMatchObject({ tool_use_id: 'tu_1', is_error: true });
    expect(done.changed).toBe(false);
    expect(await workspace.listPlacements()).toEqual(published);
  });

  it('returns invalid tool input to the model as an error result', async () => {
    const model = scriptedModel([
      async () => message([toolUse('tu_1', 'update_flow_metadata', { name: '' })], 'tool_use'),
      reply('Fixed.'),
    ]);
    const { events } = await run(model);
    expect(events.find((e) => e.type === 'tool_result')).toMatchObject({ ok: false });
    const toolResults = model.requests[1]!.messages.at(-1)!.content as Anthropic.Beta.BetaToolResultBlockParam[];
    expect(toolResults[0]!.is_error).toBe(true);
    expect(String(toolResults[0]!.content)).toContain('Invalid arguments');
  });

  it('stops at the tool-call limit without running the batch that would exceed it', async () => {
    const model = scriptedModel([
      async () => message([toolUse('tu_1', 'update_flow_metadata', { name: 'One' })], 'tool_use'),
      async () =>
        message(
          [toolUse('tu_2', 'update_flow_metadata', { name: 'Two' }), toolUse('tu_3', 'update_flow_metadata', { name: 'Three' })],
          'tool_use',
        ),
    ]);
    const { done, workspace } = await run(model, newWorkspace(), { limits: { maxToolCalls: 2 } });
    expect(done).toMatchObject({ stopReason: 'tool_limit', toolCalls: 1, changed: true });
    expect((await workspace.getSnapshot()).flow.name).toBe('One');
  });

  it('stops at the model-call limit', async () => {
    const loop: Step = async () => message([toolUse(`tu_${Math.random()}`, 'get_flow_overview', {})], 'tool_use');
    const { done } = await run(scriptedModel([loop, loop, loop]), newWorkspace(), { limits: { maxModelCalls: 2 } });
    expect(done.stopReason).toBe('model_call_limit');
    expect(done.toolCalls).toBe(2);
  });

  it('never runs tools from a refused or truncated response', async () => {
    for (const stop of ['refusal', 'max_tokens'] as const) {
      const model = scriptedModel([async () => message([toolUse('tu_1', 'update_flow_metadata', { name: 'Nope' })], stop)]);
      const { done, workspace } = await run(model);
      expect(done).toMatchObject({ stopReason: stop, toolCalls: 0, changed: false });
      expect((await workspace.getSnapshot()).flow.name).toBe(DEMO_FLOW.name);
    }
  });

  it('retries an unparseable stream and tells Studio to drop the partial text', async () => {
    const model = scriptedModel([
      async (_req, onText) => {
        onText('partial');
        throw new SyntaxError('Unexpected end of JSON input');
      },
      reply('Recovered.'),
    ]);
    const { events, done } = await run(model);
    expect(events.map((e) => e.type)).toEqual(['text', 'retry', 'text', 'done']);
    expect(done.stopReason).toBe('end_turn');
  });

  it('reports API errors as an error event without leaking details', async () => {
    const model = scriptedModel([
      async () => {
        throw new Anthropic.AuthenticationError(401, { error: { message: 'bad key sk-ant-secret' } }, 'bad key sk-ant-secret', new Headers());
      },
    ]);
    const { events, done } = await run(model);
    const error = events.find((e) => e.type === 'error');
    expect(error && error.type === 'error' && error.message).toMatch(/ANTHROPIC_API_KEY/);
    expect(JSON.stringify(events)).not.toContain('sk-ant-secret');
    expect(done.stopReason).toBe('error');
  });

  it('ends as aborted when the client disconnects', async () => {
    const controller = new AbortController();
    const model = scriptedModel([
      (req) =>
        new Promise((_resolve, reject) => {
          req.signal.addEventListener('abort', () => reject(new Anthropic.APIUserAbortError()));
          controller.abort();
        }),
    ]);
    const { done } = await run(model, newWorkspace(), { signal: controller.signal });
    expect(done.stopReason).toBe('aborted');
  });

  it('ends as timeout when the turn runs out of time', async () => {
    const model = scriptedModel([
      (req) =>
        new Promise((_resolve, reject) => {
          req.signal.addEventListener('abort', () => reject(new Anthropic.APIUserAbortError()));
        }),
    ]);
    const { done } = await run(model, newWorkspace(), { limits: { timeoutMs: 20 } });
    expect(done.stopReason).toBe('timeout');
  });
});

describe('normalizeHistory', () => {
  it('keeps the last 20 text messages, starting with a user message, each cut to 4000 characters', () => {
    const history = Array.from({ length: 30 }, (_, i) => ({
      role: (i % 2 === 0 ? 'assistant' : 'user') as 'user' | 'assistant',
      text: `m${i} ${'x'.repeat(5000)}`,
    }));
    const out = normalizeHistory(history);
    expect(out[0]!.role).toBe('user');
    expect(out.length).toBeLessThanOrEqual(20);
    expect(out.every((m) => String(m.content).length <= 4000)).toBe(true);
    expect(normalizeHistory([{ role: 'user', text: '   ' }])).toEqual([]);
  });
});

describe('agent usage', () => {
  it('counts turns per workspace per day in SQL, refusing past the limit', async () => {
    const store = new SqlAgentUsageStore(await openMigratedNodeSqlite(':memory:'));
    expect(await store.takeTurn('ws_a', '2026-12-21', 2)).toBe(1);
    expect(await store.takeTurn('ws_a', '2026-12-21', 2)).toBe(2);
    expect(await store.takeTurn('ws_a', '2026-12-21', 2)).toBeNull();
    expect(await store.takeTurn('ws_b', '2026-12-21', 2)).toBe(1);
    expect(await store.takeTurn('ws_a', '2026-12-22', 2)).toBe(1);
    await store.returnTurn('ws_a', '2026-12-21');
    expect(await store.turnsUsed('ws_a', '2026-12-21')).toBe(1);
    await store.addTokens('ws_a', '2026-12-21', { inputTokens: 10, outputTokens: 5 });
    expect(await store.takeTurn('ws_a', '2026-12-21', 0)).toBeNull();
  });

  it('reads the daily limit and turns the agent off without a key', () => {
    expect(parseDailyLimit(undefined)).toBe(DEFAULT_AGENT_DAILY_LIMIT);
    expect(parseDailyLimit('200')).toBe(200);
    expect(parseDailyLimit('0')).toBe(0);
    expect(parseDailyLimit('-3')).toBe(DEFAULT_AGENT_DAILY_LIMIT);
    expect(parseDailyLimit('lots')).toBe(DEFAULT_AGENT_DAILY_LIMIT);
    expect(agentFromEnv({}, new InMemoryAgentUsageStore())).toBeUndefined();
    const on = agentFromEnv({ ANTHROPIC_API_KEY: 'test', AGENT_DAILY_LIMIT: '7' }, new InMemoryAgentUsageStore());
    expect(on).toMatchObject({ dailyLimit: 7, model: { id: 'claude-opus-5-5' } });
  });
});

/** Parses an SSE body into events. */
async function readSse(res: Response): Promise<AgentEvent[]> {
  const body = await res.text();
  return body
    .split('\n\n')
    .map((frame) => frame.split('\n').find((line) => line.startsWith('data: ')))
    .filter((line): line is string => Boolean(line))
    .map((line) => JSON.parse(line.slice(6)) as AgentEvent);
}

function appWith(agent: AgentServices | undefined) {
  return createApiApp({ studioApiKey: 'test_secret', requireAuth: true, agent });
}

const authed = (body?: unknown): RequestInit => ({
  method: body === undefined ? 'GET' : 'POST',
  headers: { 'Content-Type': 'application/json', 'X-API-Key': 'test_secret' },
  ...(body === undefined ? {} : { body: JSON.stringify(body) }),
});

describe('/v1/agent routes', () => {
  it('reports the agent as off and answers 503 without a key configured', async () => {
    const app = appWith(undefined);
    const status = await app.request('/v1/agent/status', authed());
    expect(await status.json()).toMatchObject({ enabled: false });
    const chat = await app.request('/v1/agent/chat', authed({ message: 'hi' }));
    expect(chat.status).toBe(503);
    expect(await chat.json()).toMatchObject({ code: 'agent_disabled' });
  });

  it('needs the workspace key', async () => {
    const app = appWith({ model: scriptedModel([]), usage: new InMemoryAgentUsageStore(), dailyLimit: 5 });
    expect((await app.request('/v1/agent/status')).status).toBe(401);
    expect((await app.request('/v1/agent/chat', { method: 'POST', body: '{"message":"hi"}' })).status).toBe(401);
  });

  it('validates the message', async () => {
    const app = appWith({ model: scriptedModel([]), usage: new InMemoryAgentUsageStore(), dailyLimit: 5 });
    expect((await app.request('/v1/agent/chat', authed({ message: '  ' }))).status).toBe(400);
    expect((await app.request('/v1/agent/chat', authed({ message: 'x'.repeat(4001) }))).status).toBe(400);
  });

  it('streams a turn over SSE, edits the live draft, and counts it against the daily limit', async () => {
    const usage = new InMemoryAgentUsageStore();
    const model = scriptedModel([
      async () => message([toolUse('tu_1', 'update_flow_metadata', { name: 'From chat' })], 'tool_use'),
      reply('Done.'),
      reply('Second reply.'),
    ]);
    const app = appWith({ model, usage, dailyLimit: 2 });

    const res = await app.request('/v1/agent/chat', authed({ message: 'Rename it', history: [] }));
    expect(res.status).toBe(200);
    expect(res.headers.get('Content-Type')).toBe('text/event-stream');
    const events = await readSse(res);
    expect(events.map((e) => e.type)).toEqual(['tool_call', 'tool_result', 'text', 'done']);
    expect(events.at(-1)).toMatchObject({ type: 'done', changed: true });

    const workspace = (await (await app.request('/v1/workspace', authed())).json()) as { flow: { name: string } };
    expect(workspace.flow.name).toBe('From chat');

    const status = (await (await app.request('/v1/agent/status', authed())).json()) as Record<string, unknown>;
    expect(status).toMatchObject({ enabled: true, model: 'scripted-model', dailyLimit: 2, usedToday: 1, remainingToday: 1 });

    expect((await readSse(await app.request('/v1/agent/chat', authed({ message: 'Again' })))).at(-1)).toMatchObject({
      type: 'done',
    });
    const over = await app.request('/v1/agent/chat', authed({ message: 'Third' }));
    expect(over.status).toBe(429);
    expect(await over.json()).toMatchObject({ code: 'agent_quota', dailyLimit: 2 });
  });

  it('gives the turn back when the model is never reached', async () => {
    const usage = new InMemoryAgentUsageStore();
    const model = scriptedModel([
      async () => {
        throw new Anthropic.InternalServerError(500, undefined, 'down', new Headers());
      },
    ]);
    const app = appWith({ model, usage, dailyLimit: 1 });
    const events = await readSse(await app.request('/v1/agent/chat', authed({ message: 'hi' })));
    expect(events.map((e) => e.type)).toEqual(['error', 'done']);
    const status = (await (await app.request('/v1/agent/status', authed())).json()) as Record<string, unknown>;
    expect(status).toMatchObject({ usedToday: 0, remainingToday: 1 });
  });

  it('runs one turn at a time per workspace', async () => {
    let release!: () => void;
    const gate = new Promise<void>((resolve) => (release = resolve));
    const model = scriptedModel([
      async () => {
        await gate;
        return message([text('ok')], 'end_turn');
      },
    ]);
    const app = appWith({ model, usage: new InMemoryAgentUsageStore(), dailyLimit: 10 });
    const first = await app.request('/v1/agent/chat', authed({ message: 'one' }));
    const busy = await app.request('/v1/agent/chat', authed({ message: 'two' }));
    expect(busy.status).toBe(409);
    expect(await busy.json()).toMatchObject({ code: 'agent_busy' });
    release();
    expect((await readSse(first)).at(-1)).toMatchObject({ type: 'done', stopReason: 'end_turn' });
  });

  it('keeps workspaces apart: edits, quota and the busy lock belong to the caller\'s workspace', async () => {
    const keys = new InMemoryKeyStore();
    const model = scriptedModel([
      async () => message([toolUse('tu_1', 'update_flow_metadata', { name: 'Only in A' })], 'tool_use'),
      reply('Done.'),
    ]);
    const app = createApiApp({
      repo: new InMemoryFlowRepository(),
      openWorkspaceRepo: inMemoryWorkspaceRepo,
      keys,
      studioApiKey: 'test_secret',
      requireAuth: true,
      agent: { model, usage: new InMemoryAgentUsageStore(), dailyLimit: 1 },
    });
    const keyFor = async (name: string) => (await keys.createKey((await keys.createWorkspace(name, 'test')).id, 'secret', 'Server', 'test')).key;
    const a = await keyFor('A');
    const b = await keyFor('B');
    const as = (key: string, body?: unknown): RequestInit => ({
      method: body === undefined ? 'GET' : 'POST',
      headers: { 'Content-Type': 'application/json', 'X-API-Key': key },
      ...(body === undefined ? {} : { body: JSON.stringify(body) }),
    });

    await readSse(await app.request('/v1/agent/chat', as(a, { message: 'Rename' })));
    const flowOf = async (key: string) => ((await (await app.request('/v1/workspace', as(key))).json()) as { flow: { name: string } }).flow.name;
    expect(await flowOf(a)).toBe('Only in A');
    expect(await flowOf(b)).not.toBe('Only in A');

    expect((await app.request('/v1/agent/chat', as(a, { message: 'Again' }))).status).toBe(429);
    expect(await (await app.request('/v1/agent/status', as(b))).json()).toMatchObject({ usedToday: 0, remainingToday: 1 });
  });
});
