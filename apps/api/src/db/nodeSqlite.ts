/**
 * Node adapter for SqlDatabase, using Node's built-in `node:sqlite` (Node 22.13+, no native
 * dependency). Used by the Node server when DATABASE_PATH is set, and by tests (`:memory:`).
 * Not imported by the Cloudflare Worker, which uses a D1 binding instead.
 */
import { readdirSync, readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { DatabaseSync } from 'node:sqlite';
import { applyMigrations, type Migration, type SqlDatabase, type SqlStatement, type SqlValue } from './sql.js';

class NodeStatement implements SqlStatement {
  constructor(
    private readonly db: DatabaseSync,
    private readonly sql: string,
    private readonly params: SqlValue[] = [],
  ) {}

  bind(...values: SqlValue[]): SqlStatement {
    return new NodeStatement(this.db, this.sql, values);
  }

  async first<T>(): Promise<T | null> {
    return (this.db.prepare(this.sql).get(...this.params) as T | undefined) ?? null;
  }

  async all<T>(): Promise<{ results: T[] }> {
    return { results: this.db.prepare(this.sql).all(...this.params) as T[] };
  }

  async run(): Promise<unknown> {
    return this.runSync();
  }

  runSync(): unknown {
    return this.db.prepare(this.sql).run(...this.params);
  }
}

/** Opens (or creates) a SQLite database file, or an in-memory one with `:memory:`. */
export function openNodeSqlite(path: string): SqlDatabase {
  const db = new DatabaseSync(path);
  db.exec('PRAGMA foreign_keys = ON');
  if (path !== ':memory:') db.exec('PRAGMA journal_mode = WAL');

  return {
    prepare: (sql) => new NodeStatement(db, sql),
    async batch(statements) {
      db.exec('BEGIN');
      try {
        const results = statements.map((s) => (s as NodeStatement).runSync());
        db.exec('COMMIT');
        return results;
      } catch (err) {
        db.exec('ROLLBACK');
        throw err;
      }
    },
    async exec(sql) {
      db.exec(sql);
      return undefined;
    },
  };
}

/** apps/api/migrations, from both src/ (tsx) and dist/ (compiled). */
const MIGRATIONS_DIR = join(dirname(fileURLToPath(import.meta.url)), '..', '..', 'migrations');

export function loadMigrations(dir = MIGRATIONS_DIR): Migration[] {
  return readdirSync(dir)
    .filter((f) => f.endsWith('.sql'))
    .map((name) => ({ name, sql: readFileSync(join(dir, name), 'utf8') }));
}

/** Opens the database and brings its schema up to date. */
export async function openMigratedNodeSqlite(path: string): Promise<SqlDatabase> {
  const db = openNodeSqlite(path);
  await applyMigrations(db, loadMigrations());
  return db;
}
