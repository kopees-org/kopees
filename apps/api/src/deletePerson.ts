/**
 * Deletes one app user's events from the archive.
 *
 * Archive files hold the events of many people, so they are read and written again without
 * that person. That can be a year of files, so it runs in the background, a part at a time.
 *
 * Batches received before the request can still be in a queue, or wait for a retry for up to a
 * week. They're dropped when they are counted, and a second pass over the archive after that
 * week removes whatever slipped past the first. Then the person's id is forgotten here too.
 */
import type { AnalyticsEvent } from '@kopees/core';
import { EVENT_FOLDERS, RECOUNT_DAYS } from './eventPipeline.js';
import type { SyncSql } from './peopleLedger.js';

const DAY_MS = 86_400_000;
/** The second pass starts this long after the request, once no older batch can be waiting. */
export const SECOND_PASS_MS = (RECOUNT_DAYS + 1) * DAY_MS;
/** What people are told: the second pass plus a day to finish it. */
export const DELETED_WITHIN_MS = SECOND_PASS_MS + DAY_MS;

/** Files handled in one step, and how many of them at once. */
const FILES_PER_STEP = 100;
const FILES_AT_ONCE = 4;

/** The parts of an R2 bucket this uses. */
export interface RewritableFiles {
  /** Keys that start with `prefix` and come after `after`, in alphabetical order. */
  list(prefix: string, after: string, limit: number): Promise<{ keys: string[]; more: boolean }>;
  read(key: string): Promise<{ body: string; etag: string } | null>;
  /** Writes the file only if it's still the one that was read. */
  replace(key: string, body: string, etag: string): Promise<void>;
  remove(key: string): Promise<void>;
}

/** An archive file without the events of `people`, or null when there are none in it. */
export function withoutPeople(body: string, people: ReadonlySet<string>): string | null {
  const lines = body.split('\n').filter(Boolean);
  const kept = lines.filter((line) => {
    try {
      return !people.has((JSON.parse(line) as AnalyticsEvent).userId);
    } catch {
      return true; // Not an event, so it names nobody.
    }
  });
  return kept.length === lines.length ? null : kept.map((line) => `${line}\n`).join('');
}

/** The people to delete, kept in a workspace's Durable Object until nothing of them is left. */
export class PeopleToDelete {
  private readonly requested = new Map<string, number>();

  constructor(private readonly sql: SyncSql) {
    sql.exec(
      `CREATE TABLE IF NOT EXISTS people_to_delete (
         user_id TEXT PRIMARY KEY, requested_at INTEGER NOT NULL, passes INTEGER NOT NULL DEFAULT 0, in_pass INTEGER NOT NULL DEFAULT 0
       )`,
    );
    // Where the pass over the archive is. No row: none is running.
    sql.exec('CREATE TABLE IF NOT EXISTS people_pass (id INTEGER PRIMARY KEY CHECK (id = 1), folder INTEGER NOT NULL, after TEXT NOT NULL)');
    for (const row of sql.exec('SELECT user_id, requested_at FROM people_to_delete').toArray()) {
      this.requested.set(String(row.user_id), Number(row.requested_at));
    }
  }

  add(userId: string, now = Date.now()): void {
    // Asked again: start over, also when a pass is running that may have gone by their files.
    this.sql.exec(
      `INSERT INTO people_to_delete (user_id, requested_at) VALUES (?, ?)
       ON CONFLICT (user_id) DO UPDATE SET requested_at = excluded.requested_at, passes = 0, in_pass = 0`,
      userId,
      now,
    );
    this.requested.set(userId, now);
  }

  /** True for an event that arrived before its person was deleted. */
  covers(userId: string, receivedAt: number): boolean {
    return receivedAt <= (this.requested.get(userId) ?? -Infinity);
  }

  /** When there is something to do next, or null. */
  nextAt(now = Date.now()): number | null {
    if (this.position()) return now;
    const rows = this.sql.exec('SELECT passes, requested_at FROM people_to_delete').toArray();
    if (rows.length === 0) return null;
    return Math.max(now, Math.min(...rows.map((r) => (Number(r.passes) === 0 ? now : Number(r.requested_at) + SECOND_PASS_MS))));
  }

  /** Does the next part of a pass. Safe to repeat when it fails halfway. */
  async step(files: RewritableFiles, workspaceId: string, now = Date.now()): Promise<void> {
    let at = this.position();
    if (!at) {
      const due = this.sql
        .exec('UPDATE people_to_delete SET in_pass = 1 WHERE passes = 0 OR requested_at <= ? RETURNING 1', now - SECOND_PASS_MS)
        .toArray();
      if (due.length === 0) return;
      at = { folder: 0, after: '' };
      this.moveTo(at);
    }
    const people = new Set(this.sql.exec('SELECT user_id FROM people_to_delete WHERE in_pass = 1').toArray().map((r) => String(r.user_id)));
    const { keys, more } = await files.list(`${EVENT_FOLDERS[at.folder]!}/${encodeURIComponent(workspaceId)}/`, at.after, FILES_PER_STEP);
    for (let i = 0; i < keys.length; i += FILES_AT_ONCE) {
      await Promise.all(keys.slice(i, i + FILES_AT_ONCE).map((key) => rewrite(files, key, people)));
    }

    if (more && keys.length > 0) return this.moveTo({ folder: at.folder, after: keys.at(-1)! });
    if (at.folder + 1 < EVENT_FOLDERS.length) return this.moveTo({ folder: at.folder + 1, after: '' });
    this.sql.exec('DELETE FROM people_pass');
    this.sql.exec('UPDATE people_to_delete SET passes = passes + 1, in_pass = 0 WHERE in_pass = 1');
    for (const row of this.sql.exec('DELETE FROM people_to_delete WHERE passes >= 2 RETURNING user_id').toArray()) {
      this.requested.delete(String(row.user_id));
    }
  }

  private position(): { folder: number; after: string } | null {
    const row = this.sql.exec('SELECT folder, after FROM people_pass').toArray()[0];
    return row ? { folder: Number(row.folder), after: String(row.after) } : null;
  }

  private moveTo({ folder, after }: { folder: number; after: string }): void {
    this.sql.exec(
      'INSERT INTO people_pass (id, folder, after) VALUES (1, ?, ?) ON CONFLICT (id) DO UPDATE SET folder = excluded.folder, after = excluded.after',
      folder,
      after,
    );
  }
}

async function rewrite(files: RewritableFiles, key: string, people: ReadonlySet<string>): Promise<void> {
  const file = await files.read(key);
  if (!file) return;
  const body = withoutPeople(file.body, people);
  if (body === null) return;
  if (body === '') await files.remove(key);
  else await files.replace(key, body, file.etag);
}
