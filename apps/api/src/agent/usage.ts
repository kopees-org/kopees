import type { SqlDatabase } from '../db/sql.js';

export interface AgentTokenUsage {
  inputTokens: number;
  outputTokens: number;
}

export interface AgentUsageStore {
  /** Turns used by a workspace on a UTC day (`YYYY-MM-DD`). */
  turnsUsed(workspaceId: string, day: string): Promise<number>;
  /**
   * Takes one turn from the day's allowance. Returns the new count, or null when the workspace
   * has already used `limit` turns that day. Atomic: two requests can't both take the last turn.
   */
  takeTurn(workspaceId: string, day: string, limit: number): Promise<number | null>;
  /** Gives a turn back (the model was never reached, so nothing was spent). */
  returnTurn(workspaceId: string, day: string): Promise<void>;
  /** Adds the tokens a finished turn used. */
  addTokens(workspaceId: string, day: string, usage: AgentTokenUsage): Promise<void>;
}

/** Today's UTC day key, e.g. `2026-12-21`. */
export function utcDay(now: Date = new Date()): string {
  return now.toISOString().slice(0, 10);
}

/** Counters in memory: local development, tests, and Workers without a D1 binding. */
export class InMemoryAgentUsageStore implements AgentUsageStore {
  private readonly rows = new Map<string, { turns: number } & AgentTokenUsage>();

  private row(workspaceId: string, day: string) {
    const key = `${workspaceId}|${day}`;
    let row = this.rows.get(key);
    if (!row) {
      row = { turns: 0, inputTokens: 0, outputTokens: 0 };
      this.rows.set(key, row);
    }
    return row;
  }

  async turnsUsed(workspaceId: string, day: string): Promise<number> {
    return this.rows.get(`${workspaceId}|${day}`)?.turns ?? 0;
  }

  async takeTurn(workspaceId: string, day: string, limit: number): Promise<number | null> {
    const row = this.row(workspaceId, day);
    if (row.turns >= limit) return null;
    row.turns += 1;
    return row.turns;
  }

  async returnTurn(workspaceId: string, day: string): Promise<void> {
    const row = this.row(workspaceId, day);
    row.turns = Math.max(0, row.turns - 1);
  }

  async addTokens(workspaceId: string, day: string, usage: AgentTokenUsage): Promise<void> {
    const row = this.row(workspaceId, day);
    row.inputTokens += usage.inputTokens;
    row.outputTokens += usage.outputTokens;
  }
}

/** Counters in the `agent_usage` table (migrations/0004): D1 in production, SQLite when self-hosting. */
export class SqlAgentUsageStore implements AgentUsageStore {
  constructor(private readonly db: SqlDatabase) {}

  async turnsUsed(workspaceId: string, day: string): Promise<number> {
    const row = await this.db
      .prepare('SELECT turns FROM agent_usage WHERE workspace_id = ? AND day = ?')
      .bind(workspaceId, day)
      .first<{ turns: number }>();
    return row?.turns ?? 0;
  }

  async takeTurn(workspaceId: string, day: string, limit: number): Promise<number | null> {
    if (limit <= 0) return null;
    // The conditional upsert returns no row when the day's limit is already used.
    const row = await this.db
      .prepare(
        `INSERT INTO agent_usage (workspace_id, day, turns) VALUES (?, ?, 1)
         ON CONFLICT (workspace_id, day) DO UPDATE SET turns = agent_usage.turns + 1
         WHERE agent_usage.turns < ?
         RETURNING turns`,
      )
      .bind(workspaceId, day, limit)
      .first<{ turns: number }>();
    return row?.turns ?? null;
  }

  async returnTurn(workspaceId: string, day: string): Promise<void> {
    await this.db
      .prepare('UPDATE agent_usage SET turns = MAX(0, turns - 1) WHERE workspace_id = ? AND day = ?')
      .bind(workspaceId, day)
      .run();
  }

  async addTokens(workspaceId: string, day: string, usage: AgentTokenUsage): Promise<void> {
    await this.db
      .prepare(
        'UPDATE agent_usage SET input_tokens = input_tokens + ?, output_tokens = output_tokens + ? WHERE workspace_id = ? AND day = ?',
      )
      .bind(usage.inputTokens, usage.outputTokens, workspaceId, day)
      .run();
  }
}
