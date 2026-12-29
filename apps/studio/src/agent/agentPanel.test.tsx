import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { DEMO_FLOW, FlowSchema, validateFlowGraph } from '@kopees/core';
import { AgentPanel, applyAgentEvent, historyOf, type AgentTurn, type AgentTurnHooks } from './AgentPanel';
import { parseSseFrames, readAttachment, streamAgentChat, toolLabel, type AgentStatus, type AgentStreamEvent } from './agentClient';
import { chatTitle, settled, turnsToSave } from './agentChats';
import { diffFlowScreens, formatScreenFocusPrompt, revertScreenFromTurn } from './screenDiff';

const hooks: AgentTurnHooks<unknown> = {
  beginTurn: async () => null,
  endTurn: () => {},
  revertTurn: () => {},
};

const render = (status: AgentStatus, live = true) =>
  renderToStaticMarkup(
    <AgentPanel
      status={status}
      live={live}
      turns={hooks}
      onTurnFinished={() => {}}
      canPublish
      publishing={false}
      onPublish={() => {}}
    />,
  );

const frame = (event: AgentStreamEvent) => `event: ${event.type}\ndata: ${JSON.stringify(event)}\n\n`;

describe('Agent panel', () => {
  it('shows the daily quota, suggestions and a labelled composer', () => {
    const html = render({ enabled: true, period: 'day', limit: 50, used: 12, remaining: 38 });
    expect(html).toContain('12 of 50 today');
    expect(html).toContain('role="tabpanel"');
    expect(html).toContain('Message the agent');
    expect(html).toContain('Add a 3-question goal quiz');
    expect(html).toContain('role="status"');
  });

  it('turns input off at the daily limit and says when it resets', () => {
    const html = render({ enabled: true, period: 'day', limit: 5, used: 5, remaining: 0 });
    expect(html).toContain('used today&#x27;s 5 agent replies');
    expect(html).toMatch(/<textarea[^>]*disabled/);
  });

  it('needs the live workspace connection', () => {
    const html = render({ enabled: true, period: 'day', limit: 50, used: 0, remaining: 50 }, false);
    expect(html).toContain('needs a live connection');
    expect(html).toMatch(/<textarea[^>]*disabled/);
  });
});

describe('agent turn state', () => {
  const base: AgentTurn = { id: 't1', user: 'Add a quiz', assistant: '', steps: [], status: 'running' };

  it('builds a turn from streamed events', () => {
    const since = { length: 0 };
    let turn = base;
    const events: AgentStreamEvent[] = [
      { type: 'text', delta: 'On it.' },
      { type: 'tool_call', id: 'tu_1', name: 'add_screen' },
      { type: 'tool_result', id: 'tu_1', name: 'add_screen', ok: true, summary: 'Added screen "Goal quiz"' },
      { type: 'tool_call', id: 'tu_2', name: 'update_element' },
      { type: 'tool_result', id: 'tu_2', name: 'update_element', ok: false, summary: 'Rejected', error: 'Invalid arguments' },
      { type: 'text', delta: 'Added the quiz.' },
      { type: 'done', stopReason: 'end_turn', toolCalls: 2, changed: true, revision: 9 },
    ];
    for (const event of events) turn = applyAgentEvent(turn, event, since);
    expect(turn.assistant).toBe('On it.\nAdded the quiz.');
    expect(turn.steps).toEqual([
      { id: 'tu_1', name: 'add_screen', ok: true, summary: 'Added screen "Goal quiz"' },
      { id: 'tu_2', name: 'update_element', ok: false, summary: 'Invalid arguments' },
    ]);
    expect(turn).toMatchObject({ status: 'done', changed: true, stopReason: 'end_turn' });
  });

  it('drops the text of a retried response and keeps errors visible after done', () => {
    const since = { length: 0 };
    let turn = applyAgentEvent(base, { type: 'text', delta: 'Kept. ' }, since);
    turn = applyAgentEvent(turn, { type: 'tool_call', id: 'a', name: 'get_flow_overview' }, since);
    turn = applyAgentEvent(turn, { type: 'text', delta: 'half a sen' }, since);
    turn = applyAgentEvent(turn, { type: 'retry' }, since);
    expect(turn.assistant).toBe('Kept. \n');
    turn = applyAgentEvent(turn, { type: 'error', message: 'The AI service is busy' }, since);
    turn = applyAgentEvent(turn, { type: 'done', stopReason: 'error', toolCalls: 1, changed: false, revision: 3 }, since);
    expect(turn).toMatchObject({ status: 'error', error: 'The AI service is busy' });
  });

  it('sends earlier turns as plain text, skipping empty replies', () => {
    expect(
      historyOf([
        { ...base, assistant: 'Done.', status: 'done' },
        { ...base, id: 't2', user: 'Stop', assistant: '', status: 'done' },
      ]),
    ).toEqual([
      { role: 'user', text: 'Add a quiz' },
      { role: 'assistant', text: 'Done.' },
      { role: 'user', text: 'Stop' },
    ]);
  });

  it('labels tools in plain words', () => {
    expect(toolLabel('add_screen')).toBe('Add screen');
  });
});

describe('agent stream client', () => {
  afterEach(() => vi.unstubAllGlobals());

  it('parses complete SSE frames and keeps the unfinished rest', () => {
    const text = frame({ type: 'text', delta: 'a' }) + frame({ type: 'retry' }) + 'event: text\ndata: {"type":"te';
    const { events, rest } = parseSseFrames(text);
    expect(events).toEqual([{ type: 'text', delta: 'a' }, { type: 'retry' }]);
    expect(rest).toBe('event: text\ndata: {"type":"te');
  });

  it('streams events from POST /v1/agent/chat, even when frames split across chunks', async () => {
    const body = frame({ type: 'text', delta: 'Hello' }) + frame({ type: 'done', stopReason: 'end_turn', toolCalls: 0, changed: false, revision: 2 });
    const encoder = new TextEncoder();
    const fetchMock = vi.fn(async () => {
      const stream = new ReadableStream<Uint8Array>({
        start(controller) {
          controller.enqueue(encoder.encode(body.slice(0, 17)));
          controller.enqueue(encoder.encode(body.slice(17)));
          controller.close();
        },
      });
      return new Response(stream, { status: 200, headers: { 'Content-Type': 'text/event-stream' } });
    });
    vi.stubGlobal('fetch', fetchMock);

    const events: AgentStreamEvent[] = [];
    const result = await streamAgentChat({
      message: 'Hi',
      history: [],
      signal: new AbortController().signal,
      onEvent: (e) => events.push(e),
    });
    expect(result).toEqual({ ok: true });
    expect(events.map((e) => e.type)).toEqual(['text', 'done']);
    const [url, init] = fetchMock.mock.calls[0] as unknown as [string, RequestInit];
    expect(url).toContain('/v1/agent/chat');
    expect(JSON.parse(String(init.body))).toEqual({ message: 'Hi', history: [] });
  });

  it('returns the server error for quota and busy responses', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => Response.json({ error: 'Used today', code: 'agent_quota' }, { status: 429 })),
    );
    const result = await streamAgentChat({ message: 'Hi', history: [], signal: new AbortController().signal, onEvent: () => {} });
    expect(result).toEqual({ ok: false, status: 429, code: 'agent_quota', error: 'Used today' });
  });
});

describe('agent attachments', () => {
  afterEach(() => vi.unstubAllGlobals());

  it('reads text files and PDFs as base64, and refuses other types and oversized files', async () => {
    const text = await readAttachment(new File(['# Brief'], 'brief.md', { type: '' }));
    expect(text).toEqual({ ok: true, attachment: { name: 'brief.md', mediaType: 'text/markdown', data: btoa('# Brief') } });
    const pdf = await readAttachment(new File(['%PDF'], 'deck.pdf', { type: 'application/pdf' }));
    expect(pdf).toMatchObject({ ok: true, attachment: { mediaType: 'application/pdf' } });
    expect(await readAttachment(new File(['x'], 'app.exe', { type: 'application/x-msdownload' }))).toMatchObject({ ok: false });
    expect(await readAttachment(new File(['x'.repeat(201 * 1024)], 'big.txt', { type: 'text/plain' }))).toMatchObject({ ok: false });
  });

  it('mentions earlier attachments by name in the history', () => {
    expect(
      historyOf([{ id: 't', user: 'Match this', attachments: ['shot.png'], assistant: 'Done.', steps: [], status: 'done' }])[0],
    ).toEqual({ role: 'user', text: 'Match this\n[Attached: shot.png]' });
  });

  it('sends attachments with the message', async () => {
    const fetchMock = vi.fn(async () => new Response('', { status: 200, headers: { 'Content-Type': 'text/event-stream' } }));
    vi.stubGlobal('fetch', fetchMock);
    await streamAgentChat({
      message: 'Look',
      history: [],
      attachments: [{ name: 'a.md', mediaType: 'text/markdown', data: 'IyBB' }],
      signal: new AbortController().signal,
      onEvent: () => {},
    });
    const [, init] = fetchMock.mock.calls[0] as unknown as [string, RequestInit];
    expect(JSON.parse(String(init.body)).attachments).toEqual([{ name: 'a.md', mediaType: 'text/markdown', data: 'IyBB' }]);
  });

  it('shows Attach, This screen, and Memory controls', () => {
    const html = render({ enabled: true, period: 'day', limit: 50, used: 0, remaining: 50 });
    expect(html).toContain('Attach images, PDFs or text files');
    expect(html).toMatch(/aria-expanded="false"[^>]*>Memory/);
  });
});

describe('per-screen diff and selective revert', () => {
  it('summarizes modified, added, and removed screens cleanly', () => {
    const before = structuredClone(DEMO_FLOW);
    const after = structuredClone(DEMO_FLOW);
    // Modify Welcome Hero: add media + badge
    after.screens[0]!.blocks.unshift({ id: 'mascot_1', type: 'media', media: { kind: 'emoji', value: '🤩' }, align: 'center' });
    after.screens[0]!.blocks.push({ id: 'pill_1', type: 'badge', text: 'Ready!', align: 'center' });
    // Remove Calm Social Proof
    after.screens = after.screens.filter((s) => s.id !== 'calm_proof');
    // Add a new screen
    after.screens.splice(1, 0, {
      id: 'new_checkin',
      name: 'Daily Check-in',
      showProgress: true,
      showBack: true,
      skipAllowed: false,
      contentAlign: 'center',
      contentGap: 12,
      animation: { transition: 'slide_left', durationMs: 260, easing: 'ease_out' },
      ctaLabel: 'Continue',
      hideCta: false,
      blocks: [{ id: 'h_new', type: 'heading', text: 'Hi', fontSize: 25, fontWeight: '700', align: 'left', lineHeight: 1.2 }],
      next: [{ target: 'goal_quiz' }],
    });

    const changes = diffFlowScreens(before, after);
    expect(changes.map((c) => [c.screenId, c.status])).toEqual([
      ['welcome', 'modified'],
      ['new_checkin', 'added'],
      ['calm_proof', 'removed'],
    ]);
    expect(changes[0]!.summary).toContain('+1 media');
    expect(changes[0]!.summary).toContain('+1 badge');
    expect(changes[1]!.summary).toContain('New screen');
  });

  it('reverts only one modified screen while keeping edits on all other screens', () => {
    const before = structuredClone(DEMO_FLOW);
    const after = structuredClone(DEMO_FLOW);
    after.screens[0]!.ctaLabel = 'Changed Welcome';
    after.screens[1]!.ctaLabel = 'Changed Goal';

    const partial = revertScreenFromTurn(after, before, 'welcome');
    expect(partial.screens[0]!.ctaLabel).toBe(before.screens[0]!.ctaLabel);
    expect(partial.screens[1]!.ctaLabel).toBe('Changed Goal');
    expect(FlowSchema.safeParse(partial).success).toBe(true);
  });

  it('reverts an added screen and rewires incoming transitions cleanly', () => {
    const before = structuredClone(DEMO_FLOW);
    const after = structuredClone(DEMO_FLOW);
    after.screens.splice(1, 0, {
      id: 'inserted_step',
      name: 'Inserted Step',
      showProgress: true,
      showBack: true,
      skipAllowed: false,
      contentAlign: 'center',
      contentGap: 12,
      animation: { transition: 'slide_left', durationMs: 260, easing: 'ease_out' },
      ctaLabel: 'Next',
      hideCta: false,
      blocks: [{ id: 'h1', type: 'heading', text: 'Step', fontSize: 25, fontWeight: '700', align: 'left', lineHeight: 1.2 }],
      next: [{ target: 'goal_quiz' }],
    });
    after.screens[0]!.next = [{ target: 'inserted_step' }];
    after.screens[2]!.ctaLabel = 'Keep Goal Change';

    const reverted = revertScreenFromTurn(after, before, 'inserted_step');
    expect(reverted.screens.some((s) => s.id === 'inserted_step')).toBe(false);
    expect(reverted.screens[0]!.next).toEqual([{ target: 'goal_quiz' }]);
    expect(reverted.screens.find((s) => s.id === 'goal_quiz')?.ctaLabel).toBe('Keep Goal Change');
    expect(FlowSchema.safeParse(reverted).success).toBe(true);
    expect(validateFlowGraph(reverted)).toEqual([]);
  });

  it('reverts a removed screen back into place with its incoming branch restored', () => {
    const before = structuredClone(DEMO_FLOW);
    const after = structuredClone(DEMO_FLOW);
    after.screens = after.screens
      .filter((s) => s.id !== 'calm_proof')
      .map((s) => ({ ...s, next: s.next.filter((r) => r.target !== 'calm_proof') }));

    const restored = revertScreenFromTurn(after, before, 'calm_proof');
    expect(restored.screens.some((s) => s.id === 'calm_proof')).toBe(true);
    const goal = restored.screens.find((s) => s.id === 'goal_quiz')!;
    expect(goal.next.some((r) => r.target === 'calm_proof')).toBe(true);
    expect(FlowSchema.safeParse(restored).success).toBe(true);
    expect(validateFlowGraph(restored)).toEqual([]);
  });

  it('formats single-screen and multi-screen follow-up prompts unambiguously', () => {
    expect(formatScreenFocusPrompt([], '  Make copy shorter  ')).toBe('Make copy shorter');
    expect(formatScreenFocusPrompt([{ id: 'welcome', name: 'Welcome Hero' }], 'Make it warmer')).toBe(
      '[Focus on screen "Welcome Hero" (id: welcome)]\n\nMake it warmer',
    );
    expect(
      formatScreenFocusPrompt(
        [
          { id: 'welcome', name: 'Welcome Hero' },
          { id: 'goal_quiz', name: 'Primary Goal Quiz' },
        ],
        'Swap the mascots',
      ),
    ).toBe('[Focus on these screens: "Welcome Hero" (id: welcome), "Primary Goal Quiz" (id: goal_quiz)]\n\nSwap the mascots');
  });
});


describe('saved chats', () => {
  const turn = (id: string, user: string, assistant = ''): AgentTurn => ({ id, user, assistant, steps: [], status: 'done' });

  it('names a chat after its first message', () => {
    expect(chatTitle([turn('a', '  Make the\n sun set '), turn('b', 'Slower')])).toBe('Make the sun set');
    expect(chatTitle([turn('a', 'x'.repeat(200))])).toHaveLength(80);
  });

  it('saves the newest part of a very long chat', () => {
    const turns = Array.from({ length: 12 }, (_, i) => turn(`t${i}`, 'Go on', 'x'.repeat(90_000)));
    const kept = turnsToSave(turns);
    expect(kept.length).toBeLessThan(12);
    expect(kept.at(-1)!.id).toBe('t11');
    expect(JSON.stringify(kept).length).toBeLessThanOrEqual(500_000);
  });

  it('ends a reply that was running when the page closed', () => {
    expect(settled([{ ...turn('a', 'Hi'), status: 'running' }])[0]).toMatchObject({ status: 'done', stopReason: 'aborted' });
  });
});
