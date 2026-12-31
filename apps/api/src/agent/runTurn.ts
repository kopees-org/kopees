import Anthropic from '@anthropic-ai/sdk';
import type { Flow } from '@kopees/core';
import { executeMcpTool, type StudioViewState } from '@kopees/mcp';
import type { LiveWorkspaceService } from '../workspace.js';
import type { BrandAsset } from '../brand.js';
import { attachmentBlocks, type AgentAttachment } from './attachments.js';
import { BRAND_TOOL_DEFINITIONS, brandContext, describeBrandTool, isBrandTool, runBrandTool, type BrandToolScope } from './brand.js';
import { compactToolResult, flowGraphIssues } from './compact.js';
import { MEMORY_TOOL_DEFINITION, describeMemoryCommand, type workspaceMemoryTool } from './memory.js';
import type { AgentModel } from './model.js';
import { AGENT_SYSTEM_PROMPT, describeStudioContext } from './prompt.js';
import { blockedAgentToolInput, buildAgentTools, isAgentTool } from './tools.js';

/** A previous message of the chat, as plain text (Studio keeps the transcript). */
export interface AgentHistoryMessage {
  role: 'user' | 'assistant';
  text: string;
}

export interface AgentTurnLimits {
  /** Tool calls per turn. */
  maxToolCalls: number;
  /** Model calls per turn (each tool round is one). */
  maxModelCalls: number;
  /** Wall-clock budget for the whole turn, in ms. */
  timeoutMs: number;
}

export const DEFAULT_AGENT_LIMITS: AgentTurnLimits = { maxToolCalls: 40, maxModelCalls: 20, timeoutMs: 180_000 };

/** Limits on what a client may send. */
export const AGENT_INPUT_LIMITS = { messageChars: 4_000, historyMessages: 20, historyChars: 4_000 };

/** Consecutive unparseable responses (eager tool input streaming) retried before giving up. */
const MAX_STREAM_RETRIES = 2;

export type AgentStopReason =
  | 'end_turn'
  | 'tool_limit'
  | 'model_call_limit'
  | 'timeout'
  | 'aborted'
  | 'refusal'
  | 'max_tokens'
  | 'error';

export interface AgentUsageTotals {
  inputTokens: number;
  outputTokens: number;
  cacheReadTokens: number;
  cacheWriteTokens: number;
}

/** Events streamed to Studio (SSE). Thinking is never sent; text, tool activity and flow snapshots are. */
export type AgentEvent =
  | { type: 'text'; delta: string }
  /** The current response is being retried: drop the text it streamed since the last tool round. */
  | { type: 'retry' }
  | { type: 'tool_call'; id: string; name: string }
  | { type: 'tool_result'; id: string; name: string; ok: boolean; summary: string; error?: string }
  /** Live draft snapshot sent in-band after mutating tools so Studio stays synced even if EventSource drops. */
  | { type: 'flow'; flow: Flow; revision: number; studioState?: StudioViewState }
  | {
      type: 'done';
      stopReason: AgentStopReason;
      toolCalls: number;
      /** True when the draft changed. One Studio Undo (POST /v1/workspace/undo) reverts the whole turn. */
      changed: boolean;
      revision: number;
      /** Final draft flow when `changed` is true, so Studio never misses the end state. */
      flow?: Flow;
      usage: AgentUsageTotals;
    }
  | { type: 'error'; message: string };

export interface RunAgentTurnOptions {
  model: AgentModel;
  workspace: LiveWorkspaceService;
  /** The Kopees API's address as phones know it, for pictures of icons. */
  apiUrl?: string;
  message: string;
  history?: AgentHistoryMessage[];
  /** Files sent with this message (images, PDFs, text), already validated by parseAttachments. */
  attachments?: AgentAttachment[];
  /** The workspace's memory tool (see memory.ts). Without it the agent has no memory tool. */
  memory?: ReturnType<typeof workspaceMemoryTool>;
  /** The team's own files. Without it the agent can't see brand assets. */
  brand?: BrandToolScope;
  emit: (event: AgentEvent) => void | Promise<void>;
  /** Aborts the turn (the client disconnected). */
  signal?: AbortSignal;
  limits?: Partial<AgentTurnLimits>;
  /** Actor name on the activity log and live updates. */
  actor?: string;
}

const AGENT_TOOLS = buildAgentTools();
/** Built once, so the tool list is byte-identical on every request and the cache keeps hitting. */
const toolLists = new Map<string, Anthropic.Beta.BetaToolUnion[]>();
function toolsFor(memory: boolean, brand: boolean): Anthropic.Beta.BetaToolUnion[] {
  const key = `${memory}|${brand}`;
  let tools = toolLists.get(key);
  if (!tools) {
    tools = [...AGENT_TOOLS, ...(brand ? BRAND_TOOL_DEFINITIONS : []), ...(memory ? [MEMORY_TOOL_DEFINITION] : [])];
    toolLists.set(key, tools);
  }
  return tools;
}

/** Plain-text history, trimmed to the input limits, starting with a user message. */
export function normalizeHistory(history: AgentHistoryMessage[] | undefined): Anthropic.Beta.BetaMessageParam[] {
  const recent = (history ?? [])
    .filter((m) => (m.role === 'user' || m.role === 'assistant') && typeof m.text === 'string' && m.text.trim())
    .slice(-AGENT_INPUT_LIMITS.historyMessages);
  while (recent[0] && recent[0].role !== 'user') recent.shift();
  return recent.map((m) => ({ role: m.role, content: m.text.slice(0, AGENT_INPUT_LIMITS.historyChars) }));
}

/**
 * Runs one chat turn: Claude reads and edits the live draft through the Kopees MCP tools until
 * it answers, a limit is hit, or the client goes away. Every edit in the turn collapses into one
 * undo step. Never throws: failures arrive as an `error` event followed by `done`.
 */
export async function runAgentTurn(options: RunAgentTurnOptions): Promise<AgentEvent & { type: 'done' }> {
  const limits = { ...DEFAULT_AGENT_LIMITS, ...options.limits };
  const actor = options.actor ?? 'studio-agent';
  const { workspace, model } = options;

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(new Error('timeout')), limits.timeoutMs);
  const onClientAbort = () => controller.abort(new Error('aborted'));
  options.signal?.addEventListener('abort', onClientAbort, { once: true });
  if (options.signal?.aborted) onClientAbort();

  const usage: AgentUsageTotals = { inputTokens: 0, outputTokens: 0, cacheReadTokens: 0, cacheWriteTokens: 0 };
  let toolCalls = 0;
  let stopReason: AgentStopReason = 'end_turn';
  const emit = async (event: AgentEvent) => {
    try {
      await options.emit(event);
    } catch {
      // The client went away; the abort signal ends the turn.
    }
  };

  const checkpoint = workspace.beginCheckpoint();
  const snapshot = await workspace.getSnapshot();
  let lastEmittedRevision = snapshot.revision;
  let assets: BrandAsset[] = [];
  try {
    assets = (await options.brand?.brand.list(options.brand.workspaceId)) ?? [];
  } catch (err) {
    // The agent still works without them.
    console.error('Reading brand assets failed', err);
  }
  const brandText = options.brand ? brandContext(assets, options.brand) : '';
  const messages: Anthropic.Beta.BetaMessageParam[] = [
    ...normalizeHistory(options.history),
    {
      role: 'user',
      content: userContent(
        `<studio_context>\n${describeStudioContext(snapshot)}\n</studio_context>\n\n${brandText && `${brandText}\n\n`}${options.message.slice(0, AGENT_INPUT_LIMITS.messageChars)}`,
        options.attachments ?? [],
      ),
    },
  ];
  const tools = toolsFor(Boolean(options.memory), Boolean(options.brand));

  try {
    let modelCalls = 0;
    let streamRetries = 0;
    for (;;) {
      if (modelCalls >= limits.maxModelCalls) {
        stopReason = 'model_call_limit';
        break;
      }
      modelCalls += 1;

      let response: Anthropic.Beta.BetaMessage;
      try {
        response = await model.respond(
          { system: AGENT_SYSTEM_PROMPT, tools, messages, signal: controller.signal },
          (delta) => void emit({ type: 'text', delta }),
        );
        streamRetries = 0;
      } catch (err) {
        if (controller.signal.aborted) throw err;
        // A tool input that couldn't be parsed, or a dropped connection, is retried; API errors aren't.
        if (err instanceof Anthropic.APIError || streamRetries >= MAX_STREAM_RETRIES) throw err;
        streamRetries += 1;
        modelCalls -= 1;
        await emit({ type: 'retry' });
        continue;
      }

      usage.inputTokens += response.usage.input_tokens;
      usage.outputTokens += response.usage.output_tokens;
      usage.cacheReadTokens += response.usage.cache_read_input_tokens ?? 0;
      usage.cacheWriteTokens += response.usage.cache_creation_input_tokens ?? 0;

      if (response.stop_reason === 'refusal') {
        stopReason = 'refusal';
        break;
      }
      const toolUses = response.content.filter((b): b is Anthropic.Beta.BetaToolUseBlock => b.type === 'tool_use');
      if (response.stop_reason === 'max_tokens') {
        // A tool input cut off here can still parse; never run it.
        stopReason = 'max_tokens';
        break;
      }
      if (response.stop_reason === 'pause_turn') {
        messages.push({ role: 'assistant', content: response.content });
        continue;
      }
      if (toolUses.length === 0) {
        stopReason = 'end_turn';
        break;
      }
      if (toolCalls + toolUses.length > limits.maxToolCalls) {
        stopReason = 'tool_limit';
        break;
      }

      messages.push({ role: 'assistant', content: response.content });
      const results: Anthropic.Beta.BetaToolResultBlockParam[] = [];
      // One at a time and in order: every tool edits the same draft.
      for (const use of toolUses) {
        if (controller.signal.aborted) throw new Error('aborted');
        toolCalls += 1;
        await emit({ type: 'tool_call', id: use.id, name: use.name });
        if (use.name === 'memory' && options.memory) {
          const summary = describeMemoryCommand(use.input);
          try {
            const content = await options.memory.run(options.memory.parse(use.input));
            await emit({ type: 'tool_result', id: use.id, name: use.name, ok: true, summary });
            results.push({ type: 'tool_result', tool_use_id: use.id, content });
          } catch (err) {
            const error = err instanceof Error ? err.message : String(err);
            await emit({ type: 'tool_result', id: use.id, name: use.name, ok: false, summary, error });
            results.push({ type: 'tool_result', tool_use_id: use.id, is_error: true, content: error });
          }
          continue;
        }
        if (isBrandTool(use.name) && options.brand) {
          const summary = describeBrandTool(use.name, use.input, assets);
          try {
            const content = await runBrandTool(use.name, use.input, options.brand, workspace, actor);
            await emit({ type: 'tool_result', id: use.id, name: use.name, ok: true, summary });
            const { flow, revision } = await workspace.getSnapshot();
            if (revision > lastEmittedRevision) {
              lastEmittedRevision = revision;
              await emit({ type: 'flow', flow, revision });
            }
            results.push({ type: 'tool_result', tool_use_id: use.id, content });
          } catch (err) {
            const error = err instanceof Error ? err.message : String(err);
            await emit({ type: 'tool_result', id: use.id, name: use.name, ok: false, summary, error });
            results.push({ type: 'tool_result', tool_use_id: use.id, is_error: true, content: error });
          }
          continue;
        }
        if (!isAgentTool(use.name)) {
          const error = `"${use.name}" isn't available to the Studio agent.`;
          await emit({ type: 'tool_result', id: use.id, name: use.name, ok: false, summary: error, error });
          results.push({ type: 'tool_result', tool_use_id: use.id, is_error: true, content: error });
          continue;
        }
        const blocked = blockedAgentToolInput(use.name, use.input);
        if (blocked) {
          await emit({ type: 'tool_result', id: use.id, name: use.name, ok: false, summary: blocked, error: blocked });
          results.push({ type: 'tool_result', tool_use_id: use.id, is_error: true, content: blocked });
          continue;
        }
        // executeMcpTool validates the input against the tool's Zod schema before running it.
        const result = await executeMcpTool(use.name, use.input, workspace, { actor, apiUrl: options.apiUrl });
        const graphIssues = flowGraphIssues(result);
        const summary = graphIssues.length > 0 ? `Flow has ${graphIssues.length} graph issue(s)` : result.summary;
        await emit({
          type: 'tool_result',
          id: use.id,
          name: use.name,
          ok: result.ok,
          summary,
          ...(result.error ? { error: result.error } : {}),
        });
        if (result.ok && result.flow && result.revision > lastEmittedRevision) {
          lastEmittedRevision = result.revision;
          await emit({
            type: 'flow',
            flow: result.flow,
            revision: result.revision,
            ...(result.studioState ? { studioState: result.studioState } : {}),
          });
        }
        results.push({
          type: 'tool_result',
          tool_use_id: use.id,
          content: compactToolResult(result),
          ...(result.ok ? {} : { is_error: true }),
        });
      }
      messages.push({ role: 'user', content: results });
    }
  } catch (err) {
    const reason = controller.signal.reason;
    if (controller.signal.aborted) {
      stopReason = reason instanceof Error && reason.message === 'timeout' ? 'timeout' : 'aborted';
    } else {
      stopReason = 'error';
      if (err instanceof Anthropic.APIError) {
        // Logged for `wrangler tail` / Workers Observability. API errors never include the key.
        console.error('Agent model call failed', err.status, err.requestID ?? '', apiErrorMessage(err));
      } else {
        console.error('Agent turn failed', err);
      }
      await emit({ type: 'error', message: describeError(err) });
    }
  } finally {
    clearTimeout(timer);
    options.signal?.removeEventListener('abort', onClientAbort);
  }

  const changed = workspace.endCheckpoint(checkpoint);
  const finalSnapshot = await workspace.getSnapshot();
  const done = {
    type: 'done' as const,
    stopReason,
    toolCalls,
    changed,
    revision: finalSnapshot.revision,
    ...(changed ? { flow: finalSnapshot.flow } : {}),
    usage,
  };
  await emit(done);
  return done;
}

/** The message from the API's error body (`{ error: { message } }`), cut to a readable length. */
function apiErrorMessage(err: InstanceType<typeof Anthropic.APIError>): string {
  const body = err.error as { error?: { message?: unknown } } | undefined;
  const message = typeof body?.error?.message === 'string' ? body.error.message : err.message;
  return message.slice(0, 300);
}

/** The user message: attachments first, then the text. */
function userContent(text: string, attachments: AgentAttachment[]): string | Anthropic.Beta.BetaContentBlockParam[] {
  if (attachments.length === 0) return text;
  return [...attachmentBlocks(attachments), { type: 'text', text }];
}

/** A message safe to show in Studio (no keys, no stack traces). */
export function describeError(err: unknown): string {
  if (err instanceof Anthropic.RateLimitError) return 'The AI service is busy right now. Try again in a minute.';
  if (err instanceof Anthropic.AuthenticationError || err instanceof Anthropic.PermissionDeniedError) {
    return "The server's AI key was rejected. Ask the workspace admin to check ANTHROPIC_API_KEY.";
  }
  if (err instanceof Anthropic.BadRequestError) {
    // The API's own explanation (e.g. a low credit balance or an invalid request), never the key.
    return `The AI service rejected the request: ${apiErrorMessage(err)}`;
  }
  if (err instanceof Anthropic.APIError) {
    return `The AI service returned an error${err.status ? ` (${err.status})` : ''}. Try again.`;
  }
  return 'Something went wrong while running the agent. Try again.';
}
