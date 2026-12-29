import { z } from 'zod';
import type { SqlDatabase } from '../db/sql.js';

/** Limits, so a chat always fits in one database row and lists stay short. */
export const CHAT_LIMITS = { turns: 200, jsonChars: 600_000, titleChars: 80, chatsPerFlow: 200 };

const Text = (max: number) => z.string().max(max);
const ScreenRef = z.object({ id: Text(64), name: Text(200) });

/** One message and its reply, as Studio shows them. Fields Studio doesn't know are dropped. */
export const AgentChatTurnSchema = z.object({
  id: Text(64).min(1),
  user: Text(8_000),
  attachments: z.array(Text(300)).max(10).optional(),
  focusScreens: z.array(ScreenRef).max(30).optional(),
  assistant: Text(100_000),
  steps: z.array(z.object({ id: Text(200), name: Text(100), ok: z.boolean().optional(), summary: Text(4_000).optional() })).max(200),
  status: z.enum(['running', 'done', 'error']),
  stopReason: z.enum(['end_turn', 'tool_limit', 'model_call_limit', 'timeout', 'aborted', 'refusal', 'max_tokens', 'error']).optional(),
  error: Text(2_000).optional(),
  changed: z.boolean().optional(),
  reverted: z.boolean().optional(),
  screenChanges: z
    .array(
      z.object({
        screenId: Text(64),
        screenName: Text(200),
        status: z.enum(['added', 'modified', 'removed']),
        summary: Text(2_000),
        decision: z.enum(['pending', 'accepted', 'declined']),
      }),
    )
    .max(60)
    .optional(),
});

/** The body of PUT /v1/agent/chats/:id. */
export const SaveChatBody = z.object({
  draft: Text(400).min(1),
  title: z.string().trim().min(1).max(CHAT_LIMITS.titleChars),
  turns: z.array(AgentChatTurnSchema).min(1).max(CHAT_LIMITS.turns),
});

export const RenameChatBody = z.object({ title: z.string().trim().min(1).max(CHAT_LIMITS.titleChars) });

export const isChatId = (id: string): boolean => /^[A-Za-z0-9_-]{1,64}$/.test(id);

export type AgentChatTurn = z.infer<typeof AgentChatTurnSchema>;

export interface AgentChatSummary {
  id: string;
  draftId: string;
  title: string;
  turnCount: number;
  createdAt: string;
  updatedAt: string;
}

export interface AgentChat extends AgentChatSummary {
  turns: AgentChatTurn[];
}

/** Where each workspace's conversations live. */
export interface AgentChatStore {
  /** The chats about one flow, newest first. */
  list(workspaceId: string, draftId: string): Promise<AgentChatSummary[]>;
  get(workspaceId: string, id: string): Promise<AgentChat | null>;
  /**
   * Adds a chat or replaces its turns. An existing chat keeps its flow and its title, which only
   * `rename` changes. Beyond `CHAT_LIMITS.chatsPerFlow`, the flow's oldest chats go.
   */
  save(workspaceId: string, chat: { id: string; draftId: string; title: string; turns: AgentChatTurn[] }): Promise<AgentChatSummary>;
  /** False when there is no such chat. */
  rename(workspaceId: string, id: string, title: string): Promise<boolean>;
  delete(workspaceId: string, id: string): Promise<void>;
}

interface ChatRow {
  id: string;
  draft_id: string;
  title: string;
  turn_count: number;
  created_at: string;
  updated_at: string;
  turns_json: string;
}

const COLUMNS = 'id, draft_id, title, turn_count, created_at, updated_at';

const summaryOf = (row: Omit<ChatRow, 'turns_json'>): AgentChatSummary => ({
  id: row.id,
  draftId: row.draft_id,
  title: row.title,
  turnCount: row.turn_count,
  createdAt: row.created_at,
  updatedAt: row.updated_at,
});

/** Chats in the `agent_chats` table (migrations/0018): D1 in production, SQLite when self-hosting. */
export class SqlAgentChatStore implements AgentChatStore {
  constructor(private readonly db: SqlDatabase) {}

  async list(workspaceId: string, draftId: string) {
    const { results } = await this.db
      .prepare(`SELECT ${COLUMNS} FROM agent_chats WHERE workspace_id = ? AND draft_id = ? ORDER BY updated_at DESC, id LIMIT ?`)
      .bind(workspaceId, draftId, CHAT_LIMITS.chatsPerFlow)
      .all<ChatRow>();
    return results.map(summaryOf);
  }

  async get(workspaceId: string, id: string) {
    const row = await this.db
      .prepare(`SELECT ${COLUMNS}, turns_json FROM agent_chats WHERE workspace_id = ? AND id = ?`)
      .bind(workspaceId, id)
      .first<ChatRow>();
    return row ? { ...summaryOf(row), turns: JSON.parse(row.turns_json) as AgentChatTurn[] } : null;
  }

  async save(workspaceId: string, chat: { id: string; draftId: string; title: string; turns: AgentChatTurn[] }) {
    const now = new Date().toISOString();
    const row = await this.db
      .prepare(
        `INSERT INTO agent_chats (workspace_id, id, draft_id, title, turns_json, turn_count, created_at, updated_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?)
         ON CONFLICT (workspace_id, id) DO UPDATE SET
           turns_json = excluded.turns_json, turn_count = excluded.turn_count, updated_at = excluded.updated_at
         RETURNING ${COLUMNS}`,
      )
      .bind(workspaceId, chat.id, chat.draftId, chat.title, JSON.stringify(chat.turns), chat.turns.length, now, now)
      .first<ChatRow>();
    const saved = summaryOf(row!);
    await this.db
      .prepare(
        `DELETE FROM agent_chats WHERE workspace_id = ? AND draft_id = ? AND id NOT IN (
           SELECT id FROM agent_chats WHERE workspace_id = ? AND draft_id = ? ORDER BY updated_at DESC, id LIMIT ?
         )`,
      )
      .bind(workspaceId, saved.draftId, workspaceId, saved.draftId, CHAT_LIMITS.chatsPerFlow)
      .run();
    return saved;
  }

  async rename(workspaceId: string, id: string, title: string) {
    const row = await this.db
      .prepare('UPDATE agent_chats SET title = ? WHERE workspace_id = ? AND id = ? RETURNING id')
      .bind(title, workspaceId, id)
      .first<{ id: string }>();
    return row !== null;
  }

  async delete(workspaceId: string, id: string) {
    await this.db.prepare('DELETE FROM agent_chats WHERE workspace_id = ? AND id = ?').bind(workspaceId, id).run();
  }
}

/** Chats in memory: local development, tests, and Workers without a D1 binding. */
export class InMemoryAgentChatStore implements AgentChatStore {
  private readonly chats = new Map<string, Map<string, AgentChat>>();

  private of(workspaceId: string) {
    let chats = this.chats.get(workspaceId);
    if (!chats) this.chats.set(workspaceId, (chats = new Map()));
    return chats;
  }

  async list(workspaceId: string, draftId: string) {
    return [...this.of(workspaceId).values()]
      .filter((chat) => chat.draftId === draftId)
      .sort((a, b) => b.updatedAt.localeCompare(a.updatedAt) || a.id.localeCompare(b.id))
      .map(({ turns: _turns, ...summary }) => summary);
  }

  async get(workspaceId: string, id: string) {
    return structuredClone(this.of(workspaceId).get(id) ?? null);
  }

  async save(workspaceId: string, chat: { id: string; draftId: string; title: string; turns: AgentChatTurn[] }) {
    const chats = this.of(workspaceId);
    const now = new Date().toISOString();
    const old = chats.get(chat.id);
    const summary = {
      id: chat.id,
      draftId: old?.draftId ?? chat.draftId,
      title: old?.title ?? chat.title,
      turnCount: chat.turns.length,
      createdAt: old?.createdAt ?? now,
      updatedAt: now,
    };
    chats.set(chat.id, { ...summary, turns: structuredClone(chat.turns) });
    for (const extra of (await this.list(workspaceId, summary.draftId)).slice(CHAT_LIMITS.chatsPerFlow)) chats.delete(extra.id);
    return summary;
  }

  async rename(workspaceId: string, id: string, title: string) {
    const chat = this.of(workspaceId).get(id);
    if (chat) chat.title = title;
    return Boolean(chat);
  }

  async delete(workspaceId: string, id: string) {
    this.of(workspaceId).delete(id);
  }
}
