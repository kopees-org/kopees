import type { SqlDatabase } from '../db/sql.js';

export interface AgentTokenUsage {
  inputTokens: number;
  outputTokens: number;
}

export interface AgentUsageStore {
  /** Turns used by a workspace from a UTC day (`YYYY-MM-DD`) on. */
  turnsUsed(workspaceId: string, from: string): Promise<number>;
  /**
   * Takes one turn on `day`, or returns false when the workspace has used `limit` turns since
   * `from`. Atomic: two requests can't both take the last turn.
   */
  takeTurn(workspaceId: string, day: string, limit: number, from?: string): Promise<boolean>;
  /** Gives a turn back (the model was never reached, so nothing was spent). */
  returnTurn(workspaceId: string, day: string): Promise<void>;
  /** Adds the tokens a finished turn used. */
  addTokens(workspaceId: string, day: string, usage: AgentTokenUsage): Promise<void>;
}

/** Today's UTC day key, e.g. `2026-12-21`. */
export function utcDay(now: Date = new Date()): string {
  return now.toISOString().slice(0, 10);
}

/** The first day of a day's month, e.g. `2026-12-01`. */
export const monthStart = (day: string): string => `${day.slice(0, 8)}01`;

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

  private countSince(workspaceId: string, from: string): number {
    let turns = 0;
    for (const [key, row] of this.rows) {
      const [id, day] = key.split('|') as [string, string];
      if (id === workspaceId && day >= from) turns += row.turns;
    }
    return turns;
  }

  async turnsUsed(workspaceId: string, from: string): Promise<number> {
    return this.countSince(workspaceId, from);
  }

  async takeTurn(workspaceId: string, day: string, limit: number, from = day): Promise<boolean> {
    if (this.countSince(workspaceId, from) >= limit) return false;
    this.row(workspaceId, day).turns += 1;
    return true;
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

  async turnsUsed(workspaceId: string, from: string): Promise<number> {
    const row = await this.db
      .prepare('SELECT SUM(turns) AS turns FROM agent_usage WHERE workspace_id = ? AND day >= ?')
      .bind(workspaceId, from)
      .first<{ turns: number | null }>();
    return row?.turns ?? 0;
  }

  async takeTurn(workspaceId: string, day: string, limit: number, from = day): Promise<boolean> {
    // Adds nothing, and so returns no row, when the limit is already used.
    const row = await this.db
      .prepare(
        `INSERT INTO agent_usage (workspace_id, day, turns)
         SELECT ?, ?, 1 WHERE (SELECT COALESCE(SUM(turns), 0) FROM agent_usage WHERE workspace_id = ? AND day >= ?) < ?
         ON CONFLICT (workspace_id, day) DO UPDATE SET turns = agent_usage.turns + 1
         RETURNING turns`,
      )
      .bind(workspaceId, day, workspaceId, from, limit)
      .first<{ turns: number }>();
    return row !== null;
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
