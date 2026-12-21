import type Anthropic from '@anthropic-ai/sdk';
import { betaMemoryTool, type MemoryToolHandlers } from '@anthropic-ai/sdk/helpers/beta/memory';
import type { SqlDatabase } from '../db/sql.js';

/** One memory file of a workspace. */
export interface AgentMemoryFile {
  path: string;
  content: string;
  updatedAt: string;
}

/** Where each workspace's memory files live. */
export interface AgentMemoryStore {
  list(workspaceId: string): Promise<AgentMemoryFile[]>;
  get(workspaceId: string, path: string): Promise<AgentMemoryFile | null>;
  put(workspaceId: string, path: string, content: string): Promise<void>;
  delete(workspaceId: string, path: string): Promise<void>;
  clear(workspaceId: string): Promise<void>;
}

export const MEMORY_ROOT = '/memories';
/** Limits per workspace, so memory stays small enough to read in one go. */
export const MEMORY_LIMITS = { files: 50, fileChars: 20_000, totalChars: 200_000, pathChars: 200 };

const PATH_RE = /^\/memories(\/[A-Za-z0-9._ -]+)*\/?$/;

/** A clean memory path, or an error the model can act on. */
export function normalizeMemoryPath(raw: unknown): string {
  if (typeof raw !== 'string') throw new Error('The path must be a string such as /memories/brand.md');
  const path = raw.trim().replace(/\/+$/, '') || MEMORY_ROOT;
  if (path.length > MEMORY_LIMITS.pathChars || !PATH_RE.test(path) || path.split('/').some((p) => p === '..' || p === '.')) {
    throw new Error(`Invalid path "${raw}". Paths live under ${MEMORY_ROOT}, for example ${MEMORY_ROOT}/brand.md`);
  }
  return path;
}

export class InMemoryAgentMemoryStore implements AgentMemoryStore {
  private readonly files = new Map<string, Map<string, AgentMemoryFile>>();

  private of(workspaceId: string) {
    let files = this.files.get(workspaceId);
    if (!files) {
      files = new Map();
      this.files.set(workspaceId, files);
    }
    return files;
  }

  async list(workspaceId: string) {
    return [...this.of(workspaceId).values()].sort((a, b) => a.path.localeCompare(b.path));
  }
  async get(workspaceId: string, path: string) {
    return this.of(workspaceId).get(path) ?? null;
  }
  async put(workspaceId: string, path: string, content: string) {
    this.of(workspaceId).set(path, { path, content, updatedAt: new Date().toISOString() });
  }
  async delete(workspaceId: string, path: string) {
    this.of(workspaceId).delete(path);
  }
  async clear(workspaceId: string) {
    this.files.delete(workspaceId);
  }
}

/** Memory in the `agent_memory` table (migrations/0005): D1 in production, SQLite when self-hosting. */
export class SqlAgentMemoryStore implements AgentMemoryStore {
  constructor(private readonly db: SqlDatabase) {}

  async list(workspaceId: string) {
    const { results } = await this.db
      .prepare('SELECT path, content, updated_at FROM agent_memory WHERE workspace_id = ? ORDER BY path')
      .bind(workspaceId)
      .all<{ path: string; content: string; updated_at: string }>();
    return results.map((r) => ({ path: r.path, content: r.content, updatedAt: r.updated_at }));
  }
  async get(workspaceId: string, path: string) {
    const row = await this.db
      .prepare('SELECT path, content, updated_at FROM agent_memory WHERE workspace_id = ? AND path = ?')
      .bind(workspaceId, path)
      .first<{ path: string; content: string; updated_at: string }>();
    return row ? { path: row.path, content: row.content, updatedAt: row.updated_at } : null;
  }
  async put(workspaceId: string, path: string, content: string) {
    await this.db
      .prepare(
        `INSERT INTO agent_memory (workspace_id, path, content, updated_at) VALUES (?, ?, ?, ?)
         ON CONFLICT (workspace_id, path) DO UPDATE SET content = excluded.content, updated_at = excluded.updated_at`,
      )
      .bind(workspaceId, path, content, new Date().toISOString())
      .run();
  }
  async delete(workspaceId: string, path: string) {
    await this.db.prepare('DELETE FROM agent_memory WHERE workspace_id = ? AND path = ?').bind(workspaceId, path).run();
  }
  async clear(workspaceId: string) {
    await this.db.prepare('DELETE FROM agent_memory WHERE workspace_id = ?').bind(workspaceId).run();
  }
}

const isUnder = (path: string, dir: string) => path === dir || path.startsWith(`${dir}/`);

function numbered(content: string, range?: number[]): string {
  const lines = content.split('\n');
  const start = Math.max(1, range?.[0] ?? 1);
  const end = range?.[1] && range[1] > 0 ? Math.min(lines.length, range[1]) : lines.length;
  return lines
    .slice(start - 1, end)
    .map((line, i) => `${String(start + i).padStart(6)}\t${line}`)
    .join('\n');
}

/**
 * Handlers for Claude's memory tool (`memory_20250818`), scoped to one workspace. They follow
 * the SDK's reference behavior; errors are thrown and come back to the model as error results.
 */
export function createMemoryHandlers(store: AgentMemoryStore, workspaceId: string): MemoryToolHandlers {
  const checkSize = async (path: string, content: string) => {
    if (content.length > MEMORY_LIMITS.fileChars) {
      throw new Error(`Memory files hold at most ${MEMORY_LIMITS.fileChars} characters. Keep notes short.`);
    }
    const files = await store.list(workspaceId);
    const others = files.filter((f) => f.path !== path);
    if (others.length >= MEMORY_LIMITS.files && others.length === files.length) {
      throw new Error(`This workspace already has ${MEMORY_LIMITS.files} memory files. Update or delete one first.`);
    }
    const total = others.reduce((n, f) => n + f.content.length, 0) + content.length;
    if (total > MEMORY_LIMITS.totalChars) {
      throw new Error(`Memory is full (${MEMORY_LIMITS.totalChars} characters). Condense or delete older notes.`);
    }
  };
  const read = async (path: string) => {
    const file = await store.get(workspaceId, path);
    if (!file) throw new Error(`The path ${path} does not exist.`);
    return file;
  };

  return {
    async view({ path: raw, view_range }) {
      const path = normalizeMemoryPath(raw);
      const file = await store.get(workspaceId, path);
      if (file) return numbered(file.content, view_range ?? undefined);
      const inside = (await store.list(workspaceId)).filter((f) => isUnder(f.path, path) && f.path !== path);
      if (inside.length === 0 && path !== MEMORY_ROOT) throw new Error(`The path ${path} does not exist.`);
      const listing = inside.map((f) => `${f.content.length}\t${f.path}`).join('\n');
      return `Files in ${path} (characters, path):\n${listing || '(empty)'}`;
    },
    async create({ path: raw, file_text }) {
      const path = normalizeMemoryPath(raw);
      if (path === MEMORY_ROOT) throw new Error(`${MEMORY_ROOT} is a directory; give a file name.`);
      await checkSize(path, file_text);
      await store.put(workspaceId, path, file_text);
      return `File created successfully at ${path}`;
    },
    async str_replace({ path: raw, old_str, new_str }) {
      const path = normalizeMemoryPath(raw);
      const file = await read(path);
      const count = file.content.split(old_str).length - 1;
      if (count === 0) throw new Error(`No match for old_str in ${path}.`);
      if (count > 1) throw new Error(`old_str appears ${count} times in ${path}; include more context so it is unique.`);
      const next = file.content.replace(old_str, () => new_str);
      await checkSize(path, next);
      await store.put(workspaceId, path, next);
      return `The memory file ${path} has been edited.`;
    },
    async insert({ path: raw, insert_line, insert_text }) {
      const path = normalizeMemoryPath(raw);
      const file = await read(path);
      const lines = file.content.split('\n');
      if (insert_line < 0 || insert_line > lines.length) {
        throw new Error(`insert_line must be between 0 and ${lines.length}.`);
      }
      lines.splice(insert_line, 0, ...insert_text.split('\n'));
      const next = lines.join('\n');
      await checkSize(path, next);
      await store.put(workspaceId, path, next);
      return `Text inserted at line ${insert_line} in ${path}.`;
    },
    async delete({ path: raw }) {
      const path = normalizeMemoryPath(raw);
      if (path === MEMORY_ROOT) {
        await store.clear(workspaceId);
        return 'Deleted all memory files.';
      }
      const targets = (await store.list(workspaceId)).filter((f) => isUnder(f.path, path));
      if (targets.length === 0) throw new Error(`The path ${path} does not exist.`);
      for (const f of targets) await store.delete(workspaceId, f.path);
      return `Deleted ${path}.`;
    },
    async rename({ old_path, new_path }) {
      const from = normalizeMemoryPath(old_path);
      const to = normalizeMemoryPath(new_path);
      if (await store.get(workspaceId, to)) throw new Error(`${to} already exists.`);
      const file = await read(from);
      await store.put(workspaceId, to, file.content);
      await store.delete(workspaceId, from);
      return `Renamed ${from} to ${to}.`;
    },
  };
}

/** The memory tool for one workspace: the API definition plus its `run` dispatcher. */
export function workspaceMemoryTool(store: AgentMemoryStore, workspaceId: string) {
  return betaMemoryTool(createMemoryHandlers(store, workspaceId));
}

/** The definition sent to the API (no functions; identical for every workspace, so it caches). */
export const MEMORY_TOOL_DEFINITION: Anthropic.Beta.BetaMemoryTool20250818 = { type: 'memory_20250818', name: 'memory' };

/** A one-line description of a memory command for Studio's step list. */
export function describeMemoryCommand(input: unknown): string {
  const cmd = (input ?? {}) as { command?: string; path?: string; old_path?: string; new_path?: string };
  const path = cmd.path ?? cmd.old_path ?? MEMORY_ROOT;
  switch (cmd.command) {
    case 'view':
      return path === MEMORY_ROOT ? 'Checked its notes' : `Read note ${path}`;
    case 'create':
      return `Saved note ${path}`;
    case 'str_replace':
    case 'insert':
      return `Updated note ${path}`;
    case 'delete':
      return `Deleted note ${path}`;
    case 'rename':
      return `Renamed note to ${cmd.new_path ?? ''}`;
    default:
      return 'Used its notes';
  }
}
