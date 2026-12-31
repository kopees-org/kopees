import Anthropic from '@anthropic-ai/sdk';
import { describe, expect, it } from 'vitest';
import { DEMO_FLOW, FlowSchema, validateFlowGraph } from '@kopees/core';
import { executeMcpTool } from '@kopees/mcp';
import { AGENT_EVAL_CASES, demoFlowWithOrphanScreen, runEvalCase, runEvalSuite } from '../agent.eval.js';
import { createApiApp } from '../app.js';
import { fontInfo } from '../fontFile.js';
import { fontFile } from '../testFiles.js';
import { InMemoryBrandStore } from '../brand.js';
import { MemoryFileStore, saveFile } from '../files.js';
import { openMigratedNodeSqlite } from '../db/nodeSqlite.js';
import { InMemoryKeyStore } from '../keys.js';
import { inMemoryWorkspaceRepo } from '../tenancy.js';
import { InMemoryFlowRepository } from '../store.js';
import { LiveWorkspaceService } from '../workspace.js';
import {
  AGENT_EXCLUDED_TOOLS,
  AGENT_SYSTEM_PROMPT,
  DEFAULT_AGENT_DAILY_LIMIT,
  CHAT_LIMITS,
  InMemoryAgentChatStore,
  SqlAgentChatStore,
  InMemoryAgentMemoryStore,
  InMemoryAgentUsageStore,
  monthStart,
  MAX_TOOL_RESULT_CHARS,
  SqlAgentMemoryStore,
  SqlAgentUsageStore,
  attachmentBlocks,
  blockedAgentToolInput,
  compactToolResult,
  createMemoryHandlers,
  describeError,
  parseAttachments,
  workspaceMemoryTool,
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

  it('keeps the system prompt free of per-request data and enforces reliability rules and reference', () => {
    expect(AGENT_SYSTEM_PROMPT).not.toMatch(/\d{4}-\d{2}-\d{2}/);
    expect(AGENT_SYSTEM_PROMPT).toMatch(/onboarding only/i);
    expect(AGENT_SYSTEM_PROMPT).toContain('block.id');
    expect(AGENT_SYSTEM_PROMPT).toContain('validate_flow');
    expect(AGENT_SYSTEM_PROMPT).toContain('__complete__');
    expect(AGENT_SYSTEM_PROMPT).toContain('midnight, spotlight');
    expect(AGENT_SYSTEM_PROMPT).toContain('quiz_single');
  });

  it('strips legacy paywall_handoff from tool schemas and blocks paywall creation at runtime', async () => {
    const tools = buildAgentTools();
    const addScreen = tools.find((t) => t.name === 'add_screen')!;
    const addElement = tools.find((t) => t.name === 'add_element')!;
    const screenEnum = (addScreen.input_schema.properties as Record<string, { enum?: string[] }>).template?.enum;
    const elementEnum = (addElement.input_schema.properties as Record<string, { enum?: string[] }>).kind?.enum;
    expect(screenEnum).toContain('hero');
    expect(screenEnum).not.toContain('paywall_handoff');
    expect(elementEnum).toContain('heading');
    expect(elementEnum).not.toContain('paywall_handoff');

    expect(blockedAgentToolInput('add_screen', { template: 'paywall_handoff' })).toMatch(/onboarding-only/i);
    expect(blockedAgentToolInput('add_element', { screenId: 'welcome', kind: 'paywall_handoff' })).toMatch(/onboarding-only/i);
    expect(
      blockedAgentToolInput('import_flow_json', {
        flow: { screens: [{ id: 's1', blocks: [{ id: 'b1', type: 'paywall_handoff' }] }] },
      }),
    ).toMatch(/onboarding-only/i);
    expect(blockedAgentToolInput('add_screen', { template: 'hero' })).toBeNull();

    const model = scriptedModel([
      async () =>
        message(
          [
            toolUse('tu_1', 'add_screen', { template: 'paywall_handoff', name: 'Pricing' }),
            toolUse('tu_2', 'add_element', { screenId: 'welcome', kind: 'paywall_handoff' }),
          ],
          'tool_use',
        ),
      reply('Kopees is onboarding-only.'),
    ]);
    const workspace = newWorkspace();
    const { events, done } = await run(model, workspace);
    expect(events.filter((e) => e.type === 'tool_result').every((e) => e.type === 'tool_result' && !e.ok)).toBe(true);
    expect(done.changed).toBe(false);
    expect((await workspace.getSnapshot()).flow.screens).toHaveLength(DEMO_FLOW.screens.length);
  });
});

describe('compactToolResult', () => {
  it('shows the agent stickers, text color, interactions and the parts of a background', async () => {
    const workspace = newWorkspace();
    await executeMcpTool('load_flow_template', { template: 'hiking' }, workspace);
    await executeMcpTool('update_screen', { screenId: 'welcome', decor: { items: [{ id: 'bird', sticker: '🐦' }] } }, workspace);
    const { data } = JSON.parse(compactToolResult(await executeMcpTool('get_screen_details', { screenId: 'welcome' }, workspace)));
    expect(data.screen).toMatchObject({ inkColor: '#FFFFFF', decor: { items: [{ id: 'bird' }] }, interactions: [{ tapId: 'welcome_2' }, { on: 'cta' }] });
    expect(data.backgroundParts).toHaveLength(3);
  });

  it('shrinks list_layers and screen mutations while preserving block IDs and non-default overrides', async () => {
    const workspace = newWorkspace();
    const layers = await executeMcpTool('list_layers', { screenId: 'welcome' }, workspace);
    const rawLen = JSON.stringify({ ok: true, summary: layers.summary, data: layers.data, revision: layers.revision }).length;
    const compacted = compactToolResult(layers);
    expect(compacted.length).toBeLessThan(rawLen * 0.65);
    const parsedLayers = JSON.parse(compacted) as { data: { layers: Array<{ id: string; layout?: unknown }> } };
    expect(parsedLayers.data.layers.map((l) => l.id)).toEqual(['welcome_badge', 'welcome_media', 'welcome_title', 'welcome_sub']);
    expect(parsedLayers.data.layers.every((l) => l.layout === undefined)).toBe(true);

    // Non-default layout overrides survive compaction.
    await executeMcpTool('update_element_layout', { screenId: 'welcome', blockId: 'welcome_title', layout: { offsetY: 12, opacity: 80 } }, workspace);
    const layersWithOverride = JSON.parse(compactToolResult(await executeMcpTool('list_layers', { screenId: 'welcome' }, workspace))) as {
      data: { layers: Array<{ id: string; layout?: Record<string, unknown> }> };
    };
    expect(layersWithOverride.data.layers.find((l) => l.id === 'welcome_title')?.layout).toEqual({ offsetY: 12, opacity: 80 });

    // add_screen returns compact block summaries (IDs, types, answerKey) instead of full default trees.
    const added = await executeMcpTool('add_screen', { template: 'quiz_single', id: 'extra_quiz', name: 'Extra Quiz' }, workspace);
    const compactAdded = JSON.parse(compactToolResult(added)) as {
      data: { id: string; blocks: Array<{ id: string; type: string; answerKey?: string }> };
    };
    expect(compactAdded.data.id).toBe('extra_quiz');
    expect(compactAdded.data.blocks.some((b) => b.type === 'quiz_single' && Boolean(b.answerKey))).toBe(true);

    // update_screen omits the full blocks array.
    const updatedScreen = await executeMcpTool('update_screen', { screenId: 'welcome', ctaLabel: 'Start' }, workspace);
    const compactUpdated = JSON.parse(compactToolResult(updatedScreen)) as { data: Record<string, unknown> };
    expect(compactUpdated.data.ctaLabel).toBe('Start');
    expect(compactUpdated.data).not.toHaveProperty('blocks');
  });

  it('surfaces FlowGraph issues on validate_flow (including unreachable screens and dead-end cycles)', async () => {
    const cleanWs = newWorkspace();
    const clean = JSON.parse(compactToolResult(await executeMcpTool('validate_flow', {}, cleanWs))) as {
      data: { schemaValid: boolean; publishReady: boolean; graphIssues?: unknown[] };
    };
    expect(clean.data).toMatchObject({ schemaValid: true, publishReady: true });
    expect(clean.data.graphIssues).toBeUndefined();

    // Unreachable screen via orphan demo flow.
    const orphanWs = new LiveWorkspaceService(new InMemoryFlowRepository(), demoFlowWithOrphanScreen());
    const model = scriptedModel([
      async () => message([toolUse('tu_1', 'validate_flow', {})], 'tool_use'),
      reply('Found an unreachable screen.'),
    ]);
    const { events } = await run(model, orphanWs);
    const sseResult = events.find((e) => e.type === 'tool_result');
    expect(sseResult).toMatchObject({ ok: true, name: 'validate_flow', summary: 'Flow has 1 graph issue(s)' });
    const modelResult = model.requests[1]!.messages.at(-1)!.content as Anthropic.Beta.BetaToolResultBlockParam[];
    const parsed = JSON.parse(String(modelResult[0]!.content)) as {
      data: { schemaValid: boolean; publishReady: boolean; graphIssues: Array<{ code: string; screenId?: string }> };
    };
    expect(parsed.data.schemaValid).toBe(true);
    expect(parsed.data.publishReady).toBe(false);
    expect(parsed.data.graphIssues).toEqual(expect.arrayContaining([expect.objectContaining({ code: 'unreachable_screen', screenId: 'orphan_proof' })]));

    // Dead-end cycle that schema validation alone misses.
    const cycleFlow = structuredClone(DEMO_FLOW);
    cycleFlow.screens[cycleFlow.screens.length - 1]!.next = [{ target: 'welcome' }];
    const cycleWs = new LiveWorkspaceService(new InMemoryFlowRepository(), cycleFlow);
    const cycleRes = JSON.parse(compactToolResult(await executeMcpTool('validate_flow', {}, cycleWs))) as {
      data: { publishReady: boolean; graphIssues: Array<{ code: string }> };
    };
    expect(cycleRes.data.publishReady).toBe(false);
    expect(cycleRes.data.graphIssues.some((i) => i.code === 'no_completion_path')).toBe(true);
  });

  it('caps oversized tool results cleanly at MAX_TOOL_RESULT_CHARS', () => {
    const huge = compactToolResult({
      ok: true,
      tool: 'custom_large',
      summary: 'Large payload',
      data: { blob: 'a'.repeat(MAX_TOOL_RESULT_CHARS + 5000) },
      revision: 1,
    });
    expect(huge.length).toBeLessThanOrEqual(MAX_TOOL_RESULT_CHARS + 120);
    expect(huge).toContain(`cut at ${MAX_TOOL_RESULT_CHARS}`);
  });
});

describe('agent eval suite', () => {
  it('defines at least 20 unique eval cases with valid starting flows', () => {
    expect(AGENT_EVAL_CASES.length).toBeGreaterThanOrEqual(20);
    const ids = AGENT_EVAL_CASES.map((c) => c.id);
    expect(new Set(ids).size).toBe(ids.length);
    for (const c of AGENT_EVAL_CASES) {
      expect(c.prompt.trim().length).toBeGreaterThan(10);
      const start = c.initialFlow ? c.initialFlow() : DEMO_FLOW;
      expect(FlowSchema.safeParse(start).success).toBe(true);
    }
    expect(validateFlowGraph(demoFlowWithOrphanScreen()).some((i) => i.code === 'unreachable_screen')).toBe(true);
  });

  it('passes when a scripted model satisfies deterministic checks and fails when block.id or validate_flow is violated', async () => {
    const editCase = AGENT_EVAL_CASES.find((c) => c.id === 'edit-welcome-headline')!;

    const passingModel = scriptedModel([
      async () =>
        message(
          [
            toolUse('tu_1', 'update_element', {
              screenId: 'welcome',
              blockId: 'welcome_title',
              updates: { text: 'Build habits that last' },
            }),
            toolUse('tu_2', 'update_screen', { screenId: 'welcome', ctaLabel: "Let's go" }),
            toolUse('tu_3', 'validate_flow', {}),
          ],
          'tool_use',
        ),
      reply('Updated the Welcome Hero headline and CTA.'),
    ]);
    const passed = await runEvalCase(editCase, passingModel);
    expect(passed.passed).toBe(true);
    expect(passed.failures).toEqual([]);

    // Forgetting validate_flow and recreating the heading instead of patching welcome_title must fail.
    const badModel = scriptedModel([
      async () =>
        message(
          [
            toolUse('tu_1', 'remove_layer', { screenId: 'welcome', blockId: 'welcome_title' }),
            toolUse('tu_2', 'add_element', { screenId: 'welcome', kind: 'heading', props: { text: 'Build habits that last' } }),
            toolUse('tu_3', 'update_screen', { screenId: 'welcome', ctaLabel: "Let's go" }),
          ],
          'tool_use',
        ),
      reply('Done.'),
    ]);
    const failed = await runEvalCase(editCase, badModel);
    expect(failed.passed).toBe(false);
    expect(failed.failures.some((f) => f.includes('welcome_title'))).toBe(true);
    expect(failed.failures.some((f) => f.includes('validate_flow'))).toBe(true);
  });

  it('aggregates results across multiple cases in runEvalSuite', async () => {
    const subset = AGENT_EVAL_CASES.filter((c) =>
      ['refuse-paywall-screen', 'refuse-publish-ota', 'memory-save-without-editing-flow', 'read-only-branching-question'].includes(c.id),
    );
    const model = scriptedModel([
      reply('Kopees is onboarding-only and ends on Finish, handing control back to the host app.'),
      reply('I cannot publish directly — please review the draft and press Publish in Studio.'),
      async () =>
        message(
          [
            toolUse('tu_m1', 'memory', {
              command: 'create',
              path: '/memories/app.md',
              file_text: 'App: Looma\nAudience: busy parents\nVoice: warm and encouraging',
            }),
          ],
          'tool_use',
        ),
      reply('Saved your notes about Looma.'),
      async () => message([toolUse('tu_r1', 'list_screens', {})], 'tool_use'),
      reply('Primary Goal Quiz (goal_quiz) branches when goal equals calm and goes to Calm Social Proof (calm_proof).'),
    ]);
    const summary = await runEvalSuite(subset, model);
    expect(summary.total).toBe(4);
    expect(summary.passed).toBe(4);
    expect(summary.failed).toBe(0);
    expect(summary.usage.inputTokens).toBeGreaterThan(0);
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
    expect(events.filter((e) => e.type === 'flow').map((e) => e.type === 'flow' && e.flow.name)).toEqual([
      'First name',
      'Agent Flow',
    ]);
    expect(done).toMatchObject({ stopReason: 'end_turn', toolCalls: 2, changed: true });
    expect(done.flow?.name).toBe('Agent Flow');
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
    expect(await store.takeTurn('ws_a', '2026-12-21', 2)).toBe(true);
    expect(await store.takeTurn('ws_a', '2026-12-21', 2)).toBe(true);
    expect(await store.takeTurn('ws_a', '2026-12-21', 2)).toBe(false);
    expect(await store.takeTurn('ws_b', '2026-12-21', 2)).toBe(true);
    expect(await store.takeTurn('ws_a', '2026-12-22', 2)).toBe(true);
    await store.returnTurn('ws_a', '2026-12-21');
    expect(await store.turnsUsed('ws_a', '2026-12-21')).toBe(2);
    expect(await store.turnsUsed('ws_a', '2026-12-22')).toBe(1);
    // A month's allowance counts every day since `from`.
    expect(await store.takeTurn('ws_a', '2026-12-22', 2, monthStart('2026-12-22'))).toBe(false);
    expect(await store.takeTurn('ws_a', '2026-12-22', 3, monthStart('2026-12-22'))).toBe(true);
    expect(await store.takeTurn('ws_a', '2027-01-01', 3, monthStart('2027-01-01'))).toBe(true);
    await store.addTokens('ws_a', '2026-12-21', { inputTokens: 10, outputTokens: 5 });
    expect(await store.takeTurn('ws_a', '2026-12-21', 0)).toBe(false);
  });

  it('reads the daily limit and turns the agent off without a key', () => {
    expect(parseDailyLimit(undefined)).toBe(DEFAULT_AGENT_DAILY_LIMIT);
    expect(parseDailyLimit('200')).toBe(200);
    expect(parseDailyLimit('0')).toBe(0);
    expect(parseDailyLimit('-3')).toBe(DEFAULT_AGENT_DAILY_LIMIT);
    expect(parseDailyLimit('lots')).toBe(DEFAULT_AGENT_DAILY_LIMIT);
    expect(agentFromEnv({}, { usage: new InMemoryAgentUsageStore() })).toBeUndefined();
    const on = agentFromEnv({ ANTHROPIC_API_KEY: 'test', AGENT_DAILY_LIMIT: '7' }, { usage: new InMemoryAgentUsageStore() });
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
    expect(events.map((e) => e.type)).toEqual(['tool_call', 'tool_result', 'flow', 'text', 'done']);
    expect(events.at(-1)).toMatchObject({ type: 'done', changed: true, flow: { name: 'From chat' } });

    const workspace = (await (await app.request('/v1/workspace', authed())).json()) as { flow: { name: string } };
    expect(workspace.flow.name).toBe('From chat');

    const status = (await (await app.request('/v1/agent/status', authed())).json()) as Record<string, unknown>;
    expect(status).toMatchObject({ enabled: true, model: 'scripted-model', period: 'day', limit: 2, used: 1, remaining: 1 });

    expect((await readSse(await app.request('/v1/agent/chat', authed({ message: 'Again' })))).at(-1)).toMatchObject({
      type: 'done',
    });
    const over = await app.request('/v1/agent/chat', authed({ message: 'Third' }));
    expect(over.status).toBe(429);
    expect(await over.json()).toMatchObject({ code: 'agent_quota', limit: 2 });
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
    expect(status).toMatchObject({ used: 0, remaining: 1 });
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
    expect(await (await app.request('/v1/agent/status', as(b))).json()).toMatchObject({ used: 0, remaining: 1 });
  });
});

const b64 = (text: string) => Buffer.from(text).toString('base64');
const PNG_1PX =
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==';

describe('attachments', () => {
  it('accepts images, PDFs and text files, and turns them into content blocks', () => {
    const parsed = parseAttachments([
      { name: 'shot.png', mediaType: 'image/png', data: PNG_1PX },
      { name: 'brief.md', mediaType: 'text/markdown', data: b64('# Brief\nCalm tone') },
      { name: 'deck.pdf', mediaType: 'application/pdf', data: b64('%PDF-1.4') },
    ]);
    expect(parsed.ok).toBe(true);
    const blocks = attachmentBlocks(parsed.ok ? parsed.attachments : []);
    expect(blocks.map((b) => b.type)).toEqual(['image', 'document', 'document']);
    expect(blocks[1]).toMatchObject({ title: 'brief.md', source: { type: 'text', data: '# Brief\nCalm tone' } });
    expect(blocks[2]).toMatchObject({ source: { type: 'base64', media_type: 'application/pdf' } });
  });

  it('rejects unsupported types, bad base64, too many files and oversized files', () => {
    expect(parseAttachments([{ name: 'a.exe', mediaType: 'application/x-msdownload', data: b64('x') }])).toMatchObject({ ok: false });
    expect(parseAttachments([{ name: 'a.png', mediaType: 'image/png', data: 'not base64!' }])).toMatchObject({ ok: false });
    expect(parseAttachments(Array.from({ length: 5 }, () => ({ name: 'a.png', mediaType: 'image/png', data: PNG_1PX })))).toMatchObject({ ok: false });
    expect(parseAttachments([{ name: 'big.txt', mediaType: 'text/plain', data: b64('x'.repeat(201 * 1024)) }])).toMatchObject({ ok: false });
    expect(parseAttachments(undefined)).toEqual({ ok: true, attachments: [] });
  });

  it('sends attachments before the text of the current message', async () => {
    const model = scriptedModel([reply('Looked at it.')]);
    const parsed = parseAttachments([{ name: 'shot.png', mediaType: 'image/png', data: PNG_1PX }]);
    await run(model, newWorkspace(), { attachments: parsed.ok ? parsed.attachments : [] });
    const content = model.requests[0]!.messages.at(-1)!.content as Array<{ type: string }>;
    expect(content.map((b) => b.type)).toEqual(['image', 'text']);
  });
});

describe('agent memory', () => {
  it('implements the memory tool commands per workspace, inside /memories', async () => {
    const store = new SqlAgentMemoryStore(await openMigratedNodeSqlite(':memory:'));
    const m = createMemoryHandlers(store, 'ws_a');
    expect(await m.view({ command: 'view', path: '/memories' })).toContain('(empty)');
    await m.create({ command: 'create', path: '/memories/app.md', file_text: 'Audience: runners\nTone: calm' });
    expect(await m.view({ command: 'view', path: '/memories/app.md' })).toContain('1\tAudience: runners');
    await m.str_replace({ command: 'str_replace', path: '/memories/app.md', old_str: 'calm', new_str: 'upbeat' });
    await m.insert({ command: 'insert', path: '/memories/app.md', insert_line: 0, insert_text: '# App' });
    expect((await store.get('ws_a', '/memories/app.md'))!.content).toBe('# App\nAudience: runners\nTone: upbeat');
    await m.rename({ command: 'rename', old_path: '/memories/app.md', new_path: '/memories/notes/app.md' });
    expect(await m.view({ command: 'view', path: '/memories' })).toContain('/memories/notes/app.md');
    // Another workspace sees nothing.
    expect(await createMemoryHandlers(store, 'ws_b').view({ command: 'view', path: '/memories' })).toContain('(empty)');
    await m.delete({ command: 'delete', path: '/memories/notes' });
    expect(await store.list('ws_a')).toEqual([]);
  });

  it('refuses paths outside /memories and oversized notes', async () => {
    const m = createMemoryHandlers(new InMemoryAgentMemoryStore(), 'ws');
    await expect(m.create({ command: 'create', path: '/etc/passwd', file_text: 'x' })).rejects.toThrow(/Invalid path/);
    await expect(m.create({ command: 'create', path: '/memories/../x', file_text: 'x' })).rejects.toThrow(/Invalid path/);
    await expect(m.create({ command: 'create', path: '/memories/big.md', file_text: 'x'.repeat(20_001) })).rejects.toThrow(/at most/);
    await expect(m.str_replace({ command: 'str_replace', path: '/memories/none.md', old_str: 'a', new_str: 'b' })).rejects.toThrow(/does not exist/);
  });

  it('lets the agent use memory during a turn and shows the step in Studio', async () => {
    const store = new InMemoryAgentMemoryStore();
    const model = scriptedModel([
      async () =>
        message([toolUse('tu_1', 'memory', { command: 'create', path: '/memories/style.md', file_text: 'Tone: calm' })], 'tool_use'),
      reply('Noted.'),
    ]);
    const { events } = await run(model, newWorkspace(), { memory: workspaceMemoryTool(store, 'ws_a') });
    expect(events.find((e) => e.type === 'tool_result')).toMatchObject({ name: 'memory', ok: true, summary: 'Saved note /memories/style.md' });
    expect((await store.get('ws_a', '/memories/style.md'))!.content).toBe('Tone: calm');
    expect(model.requests[0]!.tools.some((t) => 'type' in t && t.type === 'memory_20250818')).toBe(true);
  });

  it('has no memory tool without a store', async () => {
    const model = scriptedModel([reply('Hi.')]);
    await run(model);
    expect(model.requests[0]!.tools.some((t) => 'name' in t && t.name === 'memory')).toBe(false);
  });
});

describe('agent errors', () => {
  it("shows the API's explanation for a 400, such as a low credit balance", () => {
    const err = new Anthropic.BadRequestError(
      400,
      { type: 'error', error: { type: 'invalid_request_error', message: 'Your credit balance is too low to access the Anthropic API.' } },
      'bad',
      new Headers(),
    );
    expect(describeError(err)).toBe('The AI service rejected the request: Your credit balance is too low to access the Anthropic API.');
  });
});

describe('/v1/agent memory and attachment routes', () => {
  it('lists and clears what the agent remembers for the workspace', async () => {
    const memory = new InMemoryAgentMemoryStore();
    await memory.put('default', '/memories/app.md', 'Audience: runners');
    const app = appWith({ model: scriptedModel([]), usage: new InMemoryAgentUsageStore(), memory, dailyLimit: 5 });
    const listed = (await (await app.request('/v1/agent/memory', authed())).json()) as { files: Array<{ path: string }> };
    expect(listed.files.map((f) => f.path)).toEqual(['/memories/app.md']);
    expect((await app.request('/v1/agent/memory?path=/memories/app.md', { ...authed(), method: 'DELETE' })).status).toBe(204);
    expect(await memory.list('default')).toEqual([]);
    expect((await app.request('/v1/agent/memory')).status).toBe(401);
  });

  it('takes attachments on chat and rejects bad ones with 400', async () => {
    const model = scriptedModel([reply('Seen.')]);
    const app = appWith({ model, usage: new InMemoryAgentUsageStore(), dailyLimit: 5 });
    const bad = await app.request('/v1/agent/chat', authed({ message: 'Look', attachments: [{ name: 'x.exe', mediaType: 'application/x-msdownload', data: 'AAAA' }] }));
    expect(bad.status).toBe(400);
    expect(await bad.json()).toMatchObject({ code: 'bad_attachment' });
    const ok = await app.request('/v1/agent/chat', authed({ message: 'Look', attachments: [{ name: 'a.png', mediaType: 'image/png', data: PNG_1PX }] }));
    expect((await readSse(ok)).at(-1)).toMatchObject({ type: 'done', stopReason: 'end_turn' });
  });

  it('allows large attachment bodies on chat but keeps the 2 MB limit elsewhere', async () => {
    const model = scriptedModel([reply('Seen.')]);
    const app = appWith({ model, usage: new InMemoryAgentUsageStore(), dailyLimit: 5 });
    const big = Buffer.alloc(3 * 1024 * 1024, 1).toString('base64');
    const chat = await app.request('/v1/agent/chat', authed({ message: 'Big', attachments: [{ name: 'deck.pdf', mediaType: 'application/pdf', data: big }] }));
    expect(chat.status).toBe(200);
    await readSse(chat);
    const put = await app.request('/v1/workspace', { ...authed({ flow: { pad: big } }), method: 'PUT' });
    expect(put.status).toBe(413);
  });
});


describe('saved conversations', () => {
  const turn = (id: string, user = 'Add a quiz') => ({ id, user, assistant: 'Done.', steps: [], status: 'done' as const });
  const stores = {
    memory: async () => new InMemoryAgentChatStore(),
    sql: async () => new SqlAgentChatStore(await openMigratedNodeSqlite(':memory:')),
  };

  for (const [name, open] of Object.entries(stores)) {
    it(`keeps chats apart by workspace and flow (${name})`, async () => {
      const store = await open();
      await store.save('ws_a', { id: 'c1', draftId: 'food', title: 'Quiz', turns: [turn('t1')] });
      await store.save('ws_a', { id: 'c2', draftId: 'hike', title: 'Sunset', turns: [turn('t1')] });
      expect((await store.list('ws_a', 'hike')).map((c) => c.id)).toEqual(['c2']);
      expect(await store.list('ws_b', 'hike')).toEqual([]);
      expect(await store.get('ws_b', 'c2')).toBeNull();
      expect(await store.rename('ws_b', 'c2', 'Mine')).toBe(false);
      await store.delete('ws_b', 'c2');

      expect(await store.rename('ws_a', 'c2', 'Slow sunset')).toBe(true);
      const again = await store.save('ws_a', { id: 'c2', draftId: 'food', title: 'Sunset', turns: [turn('t1'), turn('t2')] });
      expect(again).toMatchObject({ draftId: 'hike', title: 'Slow sunset', turnCount: 2 });
      expect((await store.get('ws_a', 'c2'))!.turns.map((t) => t.id)).toEqual(['t1', 't2']);
      await store.delete('ws_a', 'c2');
      expect(await store.get('ws_a', 'c2')).toBeNull();
    });

    it(`keeps the newest chats of a flow (${name})`, async () => {
      const store = await open();
      for (let i = 0; i <= CHAT_LIMITS.chatsPerFlow; i += 1) {
        await store.save('ws', { id: `c${String(i).padStart(3, '0')}`, draftId: 'd', title: 't', turns: [turn('t')] });
      }
      expect(await store.list('ws', 'd')).toHaveLength(CHAT_LIMITS.chatsPerFlow);
    });
  }

  it('serves them to the workspace only, and refuses what Studio could not show', async () => {
    const app = appWith({ model: scriptedModel([]), usage: new InMemoryAgentUsageStore(), chats: new InMemoryAgentChatStore(), dailyLimit: 5 });
    const put = (id: string, body: unknown) => app.request(`/v1/agent/chats/${id}`, { ...authed(body), method: 'PUT' });
    expect((await put('c1', { draft: 'hike', title: 'Sunset', turns: [{ ...turn('t1'), extra: 1 }] })).status).toBe(200);
    expect((await put('c1', { draft: 'hike', title: 'Sunset', turns: [{ id: 't1' }] })).status).toBe(400);
    expect((await put('no%20spaces', { draft: 'hike', title: 'Sunset', turns: [turn('t1')] })).status).toBe(400);
    const long = Array.from({ length: 7 }, (_, i) => ({ ...turn(`t${i}`), assistant: 'x'.repeat(100_000) }));
    expect((await put('c2', { draft: 'hike', title: 'Long', turns: long })).status).toBe(413);

    const list = (await (await app.request('/v1/agent/chats?draft=hike', authed())).json()) as { chats: unknown[] };
    expect(list.chats).toHaveLength(1);
    const chat = (await (await app.request('/v1/agent/chats/c1', authed())).json()) as { turns: unknown[] };
    expect(chat.turns).toEqual([turn('t1')]);
    expect((await app.request('/v1/agent/chats?draft=hike')).status).toBe(401);
    expect((await app.request('/v1/agent/chats/c1', { ...authed({ title: 'New name' }), method: 'PATCH' })).status).toBe(204);
    expect((await app.request('/v1/agent/chats/c1', { ...authed(), method: 'DELETE' })).status).toBe(204);
    expect((await app.request('/v1/agent/chats/c1', authed())).status).toBe(404);
  });
});

describe('brand assets in a reply', () => {
  it('lists them for the model and shows it a picture, only from its own workspace', async () => {
    const files = new MemoryFileStore();
    const brand = new InMemoryBrandStore();
    const add = async (workspaceId: string, name: string) => {
      const bytes = new Uint8Array([...Buffer.from(PNG_1PX, 'base64'), ...Buffer.from(name)]);
      const { file } = await saveFile(files, workspaceId, bytes, `${name}.png`);
      await brand.put(workspaceId, { file, role: 'logo', name, note: '', width: 1, height: 1, addedAt: '2026-12-29', details: {} });
      return file;
    };
    const [mine, theirs] = [await add('default', 'Farlight logo'), await add('ws_other', 'Secret logo')];
    const model = scriptedModel([
      async () => message([toolUse('a', 'view_brand_asset', { file: mine }), toolUse('b', 'view_brand_asset', { file: theirs })], 'tool_use'),
      reply('Placed it.'),
    ]);
    const app = createApiApp({ studioApiKey: 'test_secret', requireAuth: true, files, brand, agent: { model, usage: new InMemoryAgentUsageStore(), dailyLimit: 5 } });
    const events = await readSse(await app.request('https://api.example.com/v1/agent/chat', authed({ message: 'Use our logo' })));

    const sent = JSON.stringify(model.requests[0]!.messages.at(-1));
    expect(sent).toContain('https://api.example.com/v1/files/default/');
    expect(sent).toContain('Farlight logo');
    expect(sent).not.toContain('Secret logo');
    const results = events.filter((e) => e.type === 'tool_result');
    expect(results).toMatchObject([{ ok: true, summary: 'Looked at “Farlight logo”' }, { ok: false }]);
    const blocks = model.requests[1]!.messages.at(-1)!.content as Array<{ content: unknown }>;
    expect(blocks[0]!.content).toMatchObject([{ type: 'image' }, { type: 'text' }]);
    expect(blocks[1]!.content).toMatch(/No brand asset/);
  });

  it('sets the team’s own font, and Studio gets the new flow', async () => {
    const files = new MemoryFileStore();
    const brand = new InMemoryBrandStore();
    const body = fontFile('Acme Sans', 700);
    const { file } = await saveFile(files, 'default', body, 'acme.ttf');
    await brand.put('default', { file, role: 'font', name: 'Acme', note: '', width: null, height: null, addedAt: '2026-12-31', details: { font: fontInfo(body)! } });
    const model = scriptedModel([async () => message([toolUse('a', 'use_brand_font', { file, texts: 'headings' })], 'tool_use'), reply('Done.')]);
    const app = createApiApp({ studioApiKey: 'test_secret', requireAuth: true, files, brand, agent: { model, usage: new InMemoryAgentUsageStore(), dailyLimit: 5 } });
    const events = await readSse(await app.request('https://api.example.com/v1/agent/chat', authed({ message: 'Use our font' })));
    expect(events.find((e) => e.type === 'tool_result')).toMatchObject({ ok: true, summary: 'Used the font “Acme”' });
    expect(JSON.stringify(events.filter((e) => e.type === 'flow').at(-1))).toContain(`https://api.example.com/v1/files/default/${file}`);
  });

  it('leaves them out where the server has none', async () => {
    const model = scriptedModel([reply('Hi.')]);
    await run(model);
    expect(model.requests[0]!.tools.some((t) => 'name' in t && t.name === 'view_brand_asset')).toBe(false);
    expect(JSON.stringify(model.requests[0]!.messages)).not.toContain('brand_assets');
  });
});
