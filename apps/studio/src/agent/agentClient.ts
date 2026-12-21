/**
 * Talks to the Studio AI agent API (apps/api/src/agent): GET /v1/agent/status and the SSE
 * stream of POST /v1/agent/chat. EventSource can't POST, so the stream is read with fetch.
 */
import { apiFetch } from '../apiConfig';

export interface AgentStatus {
  enabled: boolean;
  model?: string;
  dailyLimit?: number;
  usedToday?: number;
  remainingToday?: number;
  busy?: boolean;
  reason?: string;
}

export type AgentStopReason =
  | 'end_turn'
  | 'tool_limit'
  | 'model_call_limit'
  | 'timeout'
  | 'aborted'
  | 'refusal'
  | 'max_tokens'
  | 'error';

/** The events of POST /v1/agent/chat (mirrors AgentEvent in apps/api/src/agent/runTurn.ts). */
export type AgentStreamEvent =
  | { type: 'text'; delta: string }
  | { type: 'retry' }
  | { type: 'tool_call'; id: string; name: string }
  | { type: 'tool_result'; id: string; name: string; ok: boolean; summary: string; error?: string }
  | { type: 'done'; stopReason: AgentStopReason; toolCalls: number; changed: boolean; revision: number }
  | { type: 'error'; message: string };

export interface AgentHistoryMessage {
  role: 'user' | 'assistant';
  text: string;
}

/** The agent's status, or null when the API can't be reached (the Agent tab stays hidden). */
export async function fetchAgentStatus(): Promise<AgentStatus | null> {
  try {
    const res = await apiFetch('/v1/agent/status');
    if (!res.ok) return null;
    return (await res.json()) as AgentStatus;
  } catch {
    return null;
  }
}

export type AgentChatResult = { ok: true } | { ok: false; status: number; code?: string; error: string };

/** Splits an SSE buffer into complete frames' data payloads; returns the unfinished rest. */
export function parseSseFrames(buffer: string): { events: AgentStreamEvent[]; rest: string } {
  const frames = buffer.split('\n\n');
  const rest = frames.pop() ?? '';
  const events: AgentStreamEvent[] = [];
  for (const frame of frames) {
    const data = frame
      .split('\n')
      .filter((line) => line.startsWith('data: '))
      .map((line) => line.slice(6))
      .join('\n');
    if (!data) continue;
    try {
      events.push(JSON.parse(data) as AgentStreamEvent);
    } catch {
      // Skip a malformed frame
    }
  }
  return { events, rest };
}

/** Sends one message and calls `onEvent` for each streamed event until the turn ends. */
export async function streamAgentChat(options: {
  message: string;
  history: AgentHistoryMessage[];
  signal: AbortSignal;
  onEvent: (event: AgentStreamEvent) => void;
}): Promise<AgentChatResult> {
  let res: Response;
  try {
    res = await apiFetch('/v1/agent/chat', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ message: options.message, history: options.history }),
      signal: options.signal,
    });
  } catch (err) {
    if (options.signal.aborted) return { ok: true };
    return { ok: false, status: 0, error: err instanceof Error ? err.message : 'Could not reach the Kopees API.' };
  }
  if (!res.ok || !res.body) {
    const body = (await res.json().catch(() => ({}))) as { error?: string; code?: string };
    return { ok: false, status: res.status, code: body.code, error: body.error ?? `The agent request failed (${res.status}).` };
  }

  const reader = res.body.getReader();
  const decoder = new TextDecoder();
  let buffer = '';
  try {
    for (;;) {
      const { value, done } = await reader.read();
      if (done) break;
      buffer += decoder.decode(value, { stream: true });
      const parsed = parseSseFrames(buffer);
      buffer = parsed.rest;
      for (const event of parsed.events) options.onEvent(event);
    }
    const tail = parseSseFrames(`${buffer}\n\n`);
    for (const event of tail.events) options.onEvent(event);
  } catch {
    // Aborted by Stop, or the connection dropped; the panel shows what arrived.
  }
  return { ok: true };
}

/** "add_screen" → "Add screen" (shown while a tool runs). */
export function toolLabel(name: string): string {
  const words = name.replace(/_/g, ' ');
  return words.charAt(0).toUpperCase() + words.slice(1);
}
