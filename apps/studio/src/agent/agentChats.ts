/** Saved conversations with the agent (GET/PUT/PATCH/DELETE /v1/agent/chats), one list per flow. */
import { apiFetch } from '../apiConfig';
import type { AgentTurn } from './AgentPanel';

export interface AgentChatSummary {
  id: string;
  title: string;
  turnCount: number;
  updatedAt: string;
}

const TITLE_CHARS = 80;
/** The server takes 200 turns and 600,000 characters. A longer chat keeps its newest part. */
const MAX_TURNS = 200;
const MAX_CHARS = 500_000;

const url = (id: string) => `/v1/agent/chats/${encodeURIComponent(id)}`;

export const newChatId = (): string => `chat_${crypto.randomUUID().replace(/-/g, '')}`;

/** A chat is named after its first message, until someone renames it. */
export function chatTitle(turns: AgentTurn[]): string {
  const words = (turns[0]?.user ?? '').replace(/\s+/g, ' ').trim() || 'New chat';
  return words.length > TITLE_CHARS ? `${words.slice(0, TITLE_CHARS - 1).trimEnd()}…` : words;
}

/** The newest turns that fit in a saved chat. */
export function turnsToSave(turns: AgentTurn[]): AgentTurn[] {
  let kept = turns.slice(-MAX_TURNS);
  while (kept.length > 1 && JSON.stringify(kept).length > MAX_CHARS) kept = kept.slice(1);
  return kept;
}

/** A reply that was running when the page closed can't go on. */
export const settled = (turns: AgentTurn[]): AgentTurn[] =>
  turns.map((t) => (t.status === 'running' ? { ...t, status: 'done' as const, stopReason: 'aborted' as const } : t));

/** Before chats were saved per flow, each browser kept one chat for every flow. */
const OLD_CHAT = 'kopees.agent.chat';

export function oldChat(): AgentTurn[] {
  try {
    const turns: unknown = JSON.parse(window.localStorage.getItem(OLD_CHAT) ?? '[]');
    return Array.isArray(turns) ? settled(turns as AgentTurn[]) : [];
  } catch {
    return [];
  }
}

export function forgetOldChat(): void {
  try {
    window.localStorage.removeItem(OLD_CHAT);
  } catch {
    // Blocked storage has no old chat either.
  }
}

/** The flow's chats, newest first, or null when they can't be loaded. */
export async function fetchChats(draftId: string): Promise<AgentChatSummary[] | null> {
  try {
    const res = await apiFetch(`/v1/agent/chats?draft=${encodeURIComponent(draftId)}`);
    return res.ok ? (((await res.json()) as { chats?: AgentChatSummary[] }).chats ?? []) : null;
  } catch {
    return null;
  }
}

export async function fetchChat(id: string): Promise<AgentTurn[] | null> {
  try {
    const res = await apiFetch(url(id));
    return res.ok ? settled(((await res.json()) as { turns: AgentTurn[] }).turns) : null;
  } catch {
    return null;
  }
}

async function send(method: string, id: string, body?: unknown): Promise<boolean> {
  try {
    const res = await apiFetch(url(id), {
      method,
      ...(body ? { headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) } : {}),
    });
    return res.ok;
  } catch {
    return false;
  }
}

let lastSave: Promise<unknown> = Promise.resolve();

/** Saves one after another, so an older copy never replaces a newer one. */
export function saveChat(id: string, draftId: string, turns: AgentTurn[]): Promise<boolean> {
  const body = { draft: draftId, title: chatTitle(turns), turns: turnsToSave(turns) };
  const saved = lastSave.then(() => send('PUT', id, body));
  lastSave = saved;
  return saved;
}

export const renameChat = (id: string, title: string) => send('PATCH', id, { title: title.trim().slice(0, TITLE_CHARS) });

/** Waits for a save on its way, which would bring the chat back. */
export const deleteChat = (id: string) => lastSave.then(() => send('DELETE', id));
