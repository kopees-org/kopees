import {
  LAST_USED_RESOLUTION_MS,
  generateKey,
  hashKey,
  looksLikeKopeesKey,
  lookupPrefix,
  newId,
  slugify,
  timingSafeEqual,
  type ApiKeyKind,
  type ApiKeyRecord,
  type CreatedApiKey,
  type KeyStore,
  type VerifiedKey,
  type WorkspaceRecord,
} from '../keys.js';
import { newWorkspaceId, type Region } from '../regions.js';
import type { SqlDatabase } from './sql.js';

interface KeyRow {
  id: string;
  workspace_id: string;
  kind: ApiKeyKind;
  prefix: string;
  name: string | null;
  created_at: string;
  last_used_at: string | null;
  revoked_at: string | null;
}

/** Two keys generated at once could share a lookup prefix: retry on the UNIQUE index. */
const CREATE_ATTEMPTS = 3;

/**
 * Workspaces and API keys on SQL (Cloudflare D1 in production, SQLite on Node).
 *
 * `reads` optionally serves `verify` from a nearby read replica (Cloudflare D1 read
 * replication). A key created a moment ago may not have reached the replica yet, so a miss
 * there is checked once more on the primary `db`. Every write goes to `db`.
 */
export class SqlKeyStore implements KeyStore {
  constructor(
    private readonly db: SqlDatabase,
    private readonly reads: SqlDatabase = db,
  ) {}

  async createWorkspace(name: string, actor = 'system', region?: Region | null): Promise<WorkspaceRecord> {
    const record = { id: newWorkspaceId(region), name, slug: slugify(name) };
    await this.db.batch([
      this.db.prepare('INSERT INTO workspaces (id, name, slug) VALUES (?, ?, ?)').bind(record.id, name, record.slug),
      this.db
        .prepare('INSERT INTO audit_log (workspace_id, actor, action, target) VALUES (?, ?, ?, ?)')
        .bind(record.id, actor, 'workspace.create', record.id),
    ]);
    return record;
  }

  async createKey(workspaceId: string, kind: ApiKeyKind, name: string | null, actor: string): Promise<CreatedApiKey> {
    for (let attempt = 1; ; attempt += 1) {
      const key = generateKey(kind);
      const record: ApiKeyRecord = {
        id: newId('key'),
        workspaceId,
        kind,
        prefix: lookupPrefix(key),
        name,
        createdAt: new Date().toISOString(),
        lastUsedAt: null,
        revokedAt: null,
      };
      try {
        await this.db.batch([
          this.db
            .prepare(
              'INSERT INTO api_keys (id, workspace_id, kind, prefix, key_hash, name, created_at) VALUES (?, ?, ?, ?, ?, ?, ?)',
            )
            .bind(record.id, workspaceId, kind, record.prefix, await hashKey(key), name, record.createdAt),
          this.db
            .prepare('INSERT INTO audit_log (workspace_id, actor, action, target, metadata_json) VALUES (?, ?, ?, ?, ?)')
            .bind(workspaceId, actor, 'key.create', record.id, JSON.stringify({ kind, prefix: record.prefix })),
        ]);
        return { record, key };
      } catch (err) {
        const message = String((err as Error)?.message ?? err);
        if (attempt >= CREATE_ATTEMPTS || !/UNIQUE constraint failed: api_keys\.prefix/i.test(message)) throw err;
      }
    }
  }

  async listKeys(workspaceId: string): Promise<ApiKeyRecord[]> {
    const { results } = await this.db
      .prepare(
        'SELECT id, workspace_id, kind, prefix, name, created_at, last_used_at, revoked_at FROM api_keys WHERE workspace_id = ? ORDER BY rowid',
      )
      .bind(workspaceId)
      .all<KeyRow>();
    return results.map(toRecord);
  }

  async revokeKey(workspaceId: string, keyId: string, actor: string): Promise<boolean> {
    const existing = await this.db
      .prepare('SELECT revoked_at FROM api_keys WHERE workspace_id = ? AND id = ?')
      .bind(workspaceId, keyId)
      .first<{ revoked_at: string | null }>();
    if (!existing) return false;
    if (existing.revoked_at) return true;
    await this.db.batch([
      this.db
        .prepare('UPDATE api_keys SET revoked_at = ? WHERE workspace_id = ? AND id = ? AND revoked_at IS NULL')
        .bind(new Date().toISOString(), workspaceId, keyId),
      this.db
        .prepare('INSERT INTO audit_log (workspace_id, actor, action, target) VALUES (?, ?, ?, ?)')
        .bind(workspaceId, actor, 'key.revoke', keyId),
    ]);
    return true;
  }

  async verify(key: string): Promise<VerifiedKey | null> {
    if (!looksLikeKopeesKey(key)) return null;
    const find = (db: SqlDatabase) =>
      db
        .prepare(
          `SELECT k.id, k.workspace_id, k.kind, k.prefix, k.key_hash, k.last_used_at, k.revoked_at, w.deleted_at
             FROM api_keys k JOIN workspaces w ON w.id = k.workspace_id WHERE k.prefix = ?`,
        )
        .bind(lookupPrefix(key))
        .first<KeyRow & { key_hash: string; deleted_at: string | null }>();
    // Revocation is final, so a revoked row on the replica needs no second look.
    const row = (await find(this.reads)) ?? (this.reads === this.db ? null : await find(this.db));
    if (!row || row.revoked_at || row.deleted_at) return null;
    if (!timingSafeEqual(row.key_hash, await hashKey(key))) return null;

    const now = Date.now();
    if (!row.last_used_at || now - Date.parse(row.last_used_at) > LAST_USED_RESOLUTION_MS) {
      try {
        await this.db
          .prepare('UPDATE api_keys SET last_used_at = ? WHERE id = ?')
          .bind(new Date(now).toISOString(), row.id)
          .run();
      } catch {
        // Bookkeeping only: never fail a request because last_used_at couldn't be written.
      }
    }
    return { keyId: row.id, workspaceId: row.workspace_id, kind: row.kind, prefix: row.prefix };
  }
}

function toRecord(row: KeyRow): ApiKeyRecord {
  return {
    id: row.id,
    workspaceId: row.workspace_id,
    kind: row.kind,
    prefix: row.prefix,
    name: row.name,
    createdAt: row.created_at,
    lastUsedAt: row.last_used_at,
    revokedAt: row.revoked_at,
  };
}
