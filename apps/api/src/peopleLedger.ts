/**
 * Remembers who reached which step, so each person is counted once.
 *
 * `MemoryPeopleLedger` is for local development and tests. `SqlitePeopleLedger` keeps the
 * list in a Durable Object's own SQLite storage, so it survives restarts and isn't limited
 * by memory. See docs/adr/0001-analytics-store.md.
 */
export interface PeopleLedger {
  /** Notes that a person reached a step. True the first time. `day` is `2026-12-22`. */
  add(step: string, userId: string, day: string): boolean;
  /** How many people reached a step. */
  count(step: string): number;
  /** Forgets one person. True if they were known. */
  remove(userId: string): boolean;
  /** Forgets everyone. */
  clear(): void;
}

export class MemoryPeopleLedger implements PeopleLedger {
  private readonly seen = new Set<string>();

  constructor(private readonly max: number) {}

  add(step: string, userId: string): boolean {
    const mark = JSON.stringify([step, userId]);
    if (this.seen.has(mark)) return false;
    this.seen.add(mark);
    // Sets keep insertion order, so the first entry is the oldest.
    if (this.seen.size > this.max) this.seen.delete(this.seen.values().next().value!);
    return true;
  }

  count(step: string): number {
    let people = 0;
    for (const mark of this.seen) if ((JSON.parse(mark) as [string, string])[0] === step) people += 1;
    return people;
  }

  remove(userId: string): boolean {
    let known = false;
    for (const mark of this.seen) {
      if ((JSON.parse(mark) as [string, string])[1] === userId) known = this.seen.delete(mark);
    }
    return known;
  }

  clear(): void {
    this.seen.clear();
  }
}

/** The part of Durable Object SQL storage (`ctx.storage.sql`) the ledger uses. */
export interface SyncSql {
  exec(query: string, ...bindings: Array<string | number>): { toArray(): Array<Record<string, unknown>> };
}

const DAY_MS = 86_400_000;
/** Someone who stays away this long counts as new when they come back. */
export const PEOPLE_RETENTION_DAYS = 90;
/** A returning person's day is updated at most this often, to save writes. */
const REFRESH_DAYS = 7;

const dayNumber = (day: string): number => Math.floor(Date.parse(day) / DAY_MS);

export class SqlitePeopleLedger implements PeopleLedger {
  /** Step names are long and repeat for every person, so rows hold a short id instead. */
  private readonly stepIds = new Map<string, number>();

  constructor(private readonly sql: SyncSql) {
    sql.exec('CREATE TABLE IF NOT EXISTS people_steps (id INTEGER PRIMARY KEY, step TEXT NOT NULL UNIQUE, pruned INTEGER NOT NULL DEFAULT 0)');
    sql.exec(
      'CREATE TABLE IF NOT EXISTS people (step_id INTEGER NOT NULL, user_id TEXT NOT NULL, day INTEGER NOT NULL, PRIMARY KEY (step_id, user_id)) WITHOUT ROWID',
    );
  }

  /** True until the first person is noted. */
  isEmpty(): boolean {
    return this.sql.exec('SELECT 1 FROM people LIMIT 1').toArray().length === 0;
  }

  add(step: string, userId: string, day: string): boolean {
    const today = dayNumber(day);
    const id = this.idOf(step);
    const row = this.sql.exec('SELECT day FROM people WHERE step_id = ? AND user_id = ?', id, userId).toArray()[0];
    if (!row) {
      this.sql.exec('INSERT INTO people (step_id, user_id, day) VALUES (?, ?, ?)', id, userId, today);
      return true;
    }
    const last = Number(row.day);
    if (today - last >= REFRESH_DAYS) {
      this.sql.exec('UPDATE people SET day = ? WHERE step_id = ? AND user_id = ?', today, id, userId);
    }
    return today - last > PEOPLE_RETENTION_DAYS;
  }

  count(step: string): number {
    return Number(this.sql.exec('SELECT COUNT(*) AS n FROM people WHERE step_id = ?', this.idOf(step)).toArray()[0]!.n);
  }

  /**
   * Forgets people not seen for the retention time. Does one step per call, and each step
   * once a day, so no single request has to go through everyone.
   */
  pruneNext(day: string): void {
    const today = dayNumber(day);
    const due = this.sql.exec('SELECT id FROM people_steps WHERE pruned < ? LIMIT 1', today).toArray()[0];
    if (!due) return;
    this.sql.exec('DELETE FROM people WHERE step_id = ? AND day < ?', Number(due.id), today - PEOPLE_RETENTION_DAYS);
    this.sql.exec('UPDATE people_steps SET pruned = ? WHERE id = ?', today, Number(due.id));
  }

  remove(userId: string): boolean {
    // By step first, as the table is ordered: this doesn't read everyone.
    const rows = this.sql.exec('DELETE FROM people WHERE step_id IN (SELECT id FROM people_steps) AND user_id = ? RETURNING 1', userId);
    return rows.toArray().length > 0;
  }

  clear(): void {
    this.sql.exec('DELETE FROM people');
  }

  private idOf(step: string): number {
    const known = this.stepIds.get(step);
    if (known !== undefined) return known;
    this.sql.exec('INSERT INTO people_steps (step) VALUES (?) ON CONFLICT (step) DO NOTHING', step);
    const id = Number(this.sql.exec('SELECT id FROM people_steps WHERE step = ?', step).toArray()[0]!.id);
    this.stepIds.set(step, id);
    return id;
  }
}
