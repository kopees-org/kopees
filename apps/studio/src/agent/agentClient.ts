/**
 * Talks to the Studio AI agent API (apps/api/src/agent): GET /v1/agent/status and the SSE
 * stream of POST /v1/agent/chat. EventSource can't POST, so the stream is read with fetch.
 */
import { activeDraft, draftPath } from '../draftSync';
import type { Flow } from '@kopees/core';
import type { StudioViewState, WorkspaceSnapshot } from '@kopees/mcp/engine';
import { apiFetch } from '../apiConfig';

export interface AgentStatus {
  enabled: boolean;
  model?: string;
  /** Replies allowed in each `period`, which starts at midnight UTC. */
  period?: 'day' | 'month';
  limit?: number;
  used?: number;
  remaining?: number;
  /** A bigger plan has more replies. */
  canUpgrade?: boolean;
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
  | { type: 'flow'; flow: Flow; revision: number; studioState?: StudioViewState }
  | { type: 'done'; stopReason: AgentStopReason; toolCalls: number; changed: boolean; revision: number; flow?: Flow }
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

/** Fetches the server's current draft snapshot as a fallback when an agent turn finishes. */
export async function fetchWorkspaceSnapshot(): Promise<WorkspaceSnapshot | null> {
  try {
    const res = await apiFetch(draftPath('/v1/workspace', activeDraft()));
    if (!res.ok) return null;
    return (await res.json()) as WorkspaceSnapshot;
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
  attachments?: AgentAttachmentPayload[];
  signal: AbortSignal;
  onEvent: (event: AgentStreamEvent) => void;
}): Promise<AgentChatResult> {
  let res: Response;
  try {
    res = await apiFetch(draftPath('/v1/agent/chat', activeDraft()), {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        message: options.message,
        history: options.history,
        ...(options.attachments?.length ? { attachments: options.attachments } : {}),
      }),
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

// ── Attachments ──────────────────────────────────────────────────────────────

/** A file as the API takes it (see apps/api/src/agent/attachments.ts). */
export interface AgentAttachmentPayload {
  name: string;
  mediaType: string;
  /** Base64 without the `data:` prefix. */
  data: string;
}

export const ATTACHMENT_LIMITS = { files: 4, imageBytes: 5 * 1024 * 1024, pdfBytes: 10 * 1024 * 1024, textBytes: 200 * 1024 };
const IMAGE_TYPES = ['image/png', 'image/jpeg', 'image/webp', 'image/gif'];
const TEXT_TYPES = ['text/plain', 'text/markdown', 'text/csv', 'application/json'];
/** For the file input's `accept`. */
export const ATTACHMENT_ACCEPT = [...IMAGE_TYPES, 'application/pdf', ...TEXT_TYPES, '.md', '.csv', '.txt', '.json'].join(',');
/** Longest image side sent to the model; Claude scales larger images down anyway. */
const MAX_IMAGE_SIDE = 1568;

function mediaTypeOf(file: File): string {
  if (file.type) return file.type === 'text/x-markdown' ? 'text/markdown' : file.type;
  const ext = file.name.split('.').pop()?.toLowerCase();
  return ext === 'md' ? 'text/markdown' : ext === 'csv' ? 'text/csv' : ext === 'json' ? 'application/json' : ext === 'txt' ? 'text/plain' : '';
}

function toBase64(buffer: ArrayBuffer): string {
  const bytes = new Uint8Array(buffer);
  let binary = '';
  for (let i = 0; i < bytes.length; i += 0x8000) binary += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return btoa(binary);
}

/** Scales a large photo down (JPEG) so it uploads fast and costs fewer tokens. Small images pass through. */
async function shrinkImage(file: File, mediaType: string): Promise<{ blob: Blob; mediaType: string }> {
  if (mediaType === 'image/gif' || typeof createImageBitmap === 'undefined') return { blob: file, mediaType };
  const bitmap = await createImageBitmap(file);
  const scale = Math.min(1, MAX_IMAGE_SIDE / Math.max(bitmap.width, bitmap.height));
  if (scale === 1 && file.size <= 1.5 * 1024 * 1024) {
    bitmap.close();
    return { blob: file, mediaType };
  }
  const canvas = document.createElement('canvas');
  canvas.width = Math.round(bitmap.width * scale);
  canvas.height = Math.round(bitmap.height * scale);
  canvas.getContext('2d')?.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
  bitmap.close();
  const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, 'image/jpeg', 0.86));
  return blob ? { blob, mediaType: 'image/jpeg' } : { blob: file, mediaType };
}

/** Reads a picked, pasted or dropped file into a payload, or explains why it can't be sent. */
export async function readAttachment(file: File): Promise<{ ok: true; attachment: AgentAttachmentPayload } | { ok: false; error: string }> {
  const mediaType = mediaTypeOf(file);
  const name = file.name || 'pasted-image.png';
  try {
    if (IMAGE_TYPES.includes(mediaType)) {
      const shrunk = await shrinkImage(file, mediaType);
      if (shrunk.blob.size > ATTACHMENT_LIMITS.imageBytes) return { ok: false, error: `${name} is larger than 5 MB.` };
      return { ok: true, attachment: { name, mediaType: shrunk.mediaType, data: toBase64(await shrunk.blob.arrayBuffer()) } };
    }
    if (mediaType === 'application/pdf') {
      if (file.size > ATTACHMENT_LIMITS.pdfBytes) return { ok: false, error: `${name} is larger than 10 MB.` };
      return { ok: true, attachment: { name, mediaType, data: toBase64(await file.arrayBuffer()) } };
    }
    if (TEXT_TYPES.includes(mediaType)) {
      if (file.size > ATTACHMENT_LIMITS.textBytes) return { ok: false, error: `${name} is larger than 200 KB.` };
      return { ok: true, attachment: { name, mediaType, data: toBase64(await file.arrayBuffer()) } };
    }
  } catch {
    return { ok: false, error: `Couldn't read ${name}.` };
  }
  return { ok: false, error: `${name} isn't supported. Attach images, PDFs or text files.` };
}

// ── Memory ───────────────────────────────────────────────────────────────────

export interface AgentMemoryFile {
  path: string;
  content: string;
  updatedAt: string;
}

/** What the agent remembers about this workspace (empty when memory is off or unreachable). */
export async function fetchAgentMemory(): Promise<AgentMemoryFile[]> {
  try {
    const res = await apiFetch('/v1/agent/memory');
    if (!res.ok) return [];
    return ((await res.json()) as { files?: AgentMemoryFile[] }).files ?? [];
  } catch {
    return [];
  }
}

/** Forgets one note, or everything when `path` is omitted. */
export async function forgetAgentMemory(path?: string): Promise<boolean> {
  try {
    const res = await apiFetch(`/v1/agent/memory${path ? `?path=${encodeURIComponent(path)}` : ''}`, { method: 'DELETE' });
    return res.ok;
  } catch {
    return false;
  }
}

