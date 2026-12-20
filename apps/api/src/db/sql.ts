/**
 * The small slice of a SQL database Kopees needs. It is the Cloudflare D1 API shape, so a
 * `D1Database` binding fits as-is in production, and `openNodeSqlite()` (./nodeSqlite.ts)
 * adapts Node's built-in `node:sqlite` for self-hosting and tests.
 *
 * This file must stay free of Node imports: the Cloudflare Worker bundles it.
 */
export type SqlValue = string | number | null;

export interface SqlStatement {
  bind(...values: SqlValue[]): SqlStatement;
  first<T = Record<string, unknown>>(): Promise<T | null>;
  all<T = Record<string, unknown>>(): Promise<{ results: T[] }>;
  run(): Promise<unknown>;
}

export interface SqlDatabase {
  prepare(sql: string): SqlStatement;
  /** Runs the statements in one transaction: all of them apply, or none. */
  batch(statements: SqlStatement[]): Promise<unknown[]>;
  /** Runs one or more `;`-separated statements without parameters (used for migrations). */
  exec(sql: string): Promise<unknown>;
}

export interface Migration {
  /** File name, e.g. `0001_init.sql`. Applied in name order, each exactly once. */
  name: string;
  sql: string;
}

/**
 * Applies pending migrations in name order. Tracks them in `d1_migrations`, the same table
 * `wrangler d1 migrations apply` uses, so a database can move between runtimes.
 * Returns the names it applied.
 */
export async function applyMigrations(db: SqlDatabase, migrations: Migration[]): Promise<string[]> {
  await db.exec(
    'CREATE TABLE IF NOT EXISTS d1_migrations (id INTEGER PRIMARY KEY AUTOINCREMENT, name TEXT UNIQUE, applied_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP NOT NULL)',
  );
  const done = new Set(
    (await db.prepare('SELECT name FROM d1_migrations').all<{ name: string }>()).results.map((r) => r.name),
  );
  const applied: string[] = [];
  for (const migration of [...migrations].sort((a, b) => a.name.localeCompare(b.name))) {
    if (done.has(migration.name)) continue;
    await db.exec(migration.sql);
    await db.prepare('INSERT INTO d1_migrations (name) VALUES (?)').bind(migration.name).run();
    applied.push(migration.name);
  }
  return applied;
}
