/**
 * Reads from a D1 read replica (Phase 1b R.3). A replica can lag the primary by a moment,
 * so here the "replica" is a second, empty SQLite database: the worst case of lag. A miss
 * on it must be checked on the primary, and a hit must not cost a primary round trip.
 */
import { describe, expect, it } from 'vitest';
import { SessionResolver, type AuthStore } from './auth.js';
import { hashKey } from './keys.js';
import { openMigratedNodeSqlite } from './db/nodeSqlite.js';
import { SqlAuthStore } from './db/sqlAuthStore.js';
import { SqlKeyStore } from './db/sqlKeyStore.js';
import type { SqlDatabase } from './db/sql.js';

const PROFILE = { provider: 'github', providerUserId: '42', email: 'ada@example.com', name: 'Ada', avatarUrl: null } as const;
const TOKEN = 'session-token-for-tests';

/** A SqlDatabase that counts the statements it prepares. */
function counting(db: SqlDatabase): SqlDatabase & { prepared: number } {
  const wrapped = {
    prepared: 0,
    prepare(sql: string) {
      wrapped.prepared += 1;
      return db.prepare(sql);
    },
    batch: db.batch.bind(db),
    exec: db.exec.bind(db),
  };
  return wrapped;
}

async function signedIn(db: SqlDatabase): Promise<{ store: SqlAuthStore; workspaceId: string }> {
  const store = new SqlAuthStore(db);
  const { user } = await store.signIn(PROFILE);
  await store.createSession(user.id, await hashKey(TOKEN), new Date(Date.now() + 3_600_000).toISOString());
  const session = await store.getSession(await hashKey(TOKEN));
  return { store, workspaceId: session!.memberships[0]!.workspaceId };
}

describe('session lookups on a lagging replica', () => {
  it('confirms a session the replica has not seen yet on the primary', async () => {
    const { store: primary, workspaceId } = await signedIn(await openMigratedNodeSqlite(':memory:'));
    const replica = new SqlAuthStore(await openMigratedNodeSqlite(':memory:'));

    const resolver = new SessionResolver(replica, primary);
    await expect(resolver.resolve(TOKEN, undefined)).resolves.toMatchObject({ status: 'ok', workspaceId });
    await expect(resolver.resolve(TOKEN, workspaceId)).resolves.toMatchObject({ status: 'ok', workspaceId });
  });

  it('confirms a membership the replica has not seen yet on the primary', async () => {
    const primaryDb = await openMigratedNodeSqlite(':memory:');
    const replicaDb = await openMigratedNodeSqlite(':memory:');
    // Both copies hold the session; only the primary has the second workspace.
    const { store: primary } = await signedIn(primaryDb);
    await signedIn(replicaDb);
    const { user } = await primary.signIn(PROFILE);
    await primaryDb.batch([
      primaryDb.prepare("INSERT INTO workspaces (id, name, slug) VALUES ('ws_new', 'New', 'new')"),
      primaryDb.prepare("INSERT INTO memberships (workspace_id, user_id, role) VALUES ('ws_new', ?, 'owner')").bind(user.id),
    ]);

    const resolver = new SessionResolver(new SqlAuthStore(replicaDb), primary);
    await expect(resolver.resolve(TOKEN, 'ws_new')).resolves.toMatchObject({ status: 'ok', workspaceId: 'ws_new' });
  });

  it('trusts replica hits and checks a miss on the primary only once per cache entry', async () => {
    const replicaDb = await openMigratedNodeSqlite(':memory:');
    const { workspaceId } = await signedIn(replicaDb);
    const primaryDb = counting(replicaDb); // same data, its own counter
    const resolver = new SessionResolver(new SqlAuthStore(replicaDb), new SqlAuthStore(primaryDb));

    await expect(resolver.resolve(TOKEN, undefined)).resolves.toMatchObject({ status: 'ok' });
    expect(primaryDb.prepared).toBe(0);

    // A workspace the user doesn't belong to anywhere: one primary check, then cached.
    await expect(resolver.resolve(TOKEN, 'ws_other')).resolves.toEqual({ status: 'forbidden' });
    const afterFirstMiss = primaryDb.prepared;
    expect(afterFirstMiss).toBeGreaterThan(0);
    await expect(resolver.resolve(TOKEN, 'ws_other')).resolves.toEqual({ status: 'forbidden' });
    expect(primaryDb.prepared).toBe(afterFirstMiss);
    expect(workspaceId).toBeTruthy();
  });

  it('turns away an unknown token after the primary agrees', async () => {
    const replica = new SqlAuthStore(await openMigratedNodeSqlite(':memory:'));
    const primary = new SqlAuthStore(await openMigratedNodeSqlite(':memory:'));
    const resolver = new SessionResolver(replica, primary);
    await expect(resolver.resolve('no-such-token', undefined)).resolves.toEqual({ status: 'none' });
  });

  it('without a separate primary behaves as before (one store)', async () => {
    const { store } = await signedIn(await openMigratedNodeSqlite(':memory:'));
    const resolver = new SessionResolver(store as AuthStore);
    await expect(resolver.resolve(TOKEN, undefined)).resolves.toMatchObject({ status: 'ok' });
    await expect(resolver.resolve(TOKEN, 'ws_other')).resolves.toEqual({ status: 'forbidden' });
  });
});

describe('API key checks on a lagging replica', () => {
  it('finds a key the replica has not seen yet on the primary', async () => {
    const primaryDb = await openMigratedNodeSqlite(':memory:');
    const primary = new SqlKeyStore(primaryDb);
    const workspace = await primary.createWorkspace('Acme');
    const { key } = await primary.createKey(workspace.id, 'secret', 'CI', 'test');

    const keys = new SqlKeyStore(primaryDb, await openMigratedNodeSqlite(':memory:'));
    await expect(keys.verify(key)).resolves.toMatchObject({ workspaceId: workspace.id, kind: 'secret' });
  });

  it('reads a key the replica has from the replica, and writes last_used_at to the primary', async () => {
    const primaryDb = counting(await openMigratedNodeSqlite(':memory:'));
    const replicaDb = counting(primaryDb); // same data, separate counter
    const workspace = await new SqlKeyStore(primaryDb).createWorkspace('Acme');
    const { key } = await new SqlKeyStore(primaryDb).createKey(workspace.id, 'publishable', null, 'test');
    primaryDb.prepared = 0;
    replicaDb.prepared = 0;

    const keys = new SqlKeyStore(primaryDb, replicaDb);
    await expect(keys.verify(key)).resolves.toMatchObject({ workspaceId: workspace.id });
    expect(replicaDb.prepared).toBe(1); // the lookup
    // The replica wraps the primary here, so its lookup shows up in both counters.
    expect(primaryDb.prepared - replicaDb.prepared).toBe(1); // last_used_at, on the primary only
  });

  it('rejects a revoked key without asking the primary again', async () => {
    const db = await openMigratedNodeSqlite(':memory:');
    const store = new SqlKeyStore(db);
    const workspace = await store.createWorkspace('Acme');
    const { key, record } = await store.createKey(workspace.id, 'secret', null, 'test');
    await store.revokeKey(workspace.id, record.id, 'test');

    const primary = counting(await openMigratedNodeSqlite(':memory:'));
    await expect(new SqlKeyStore(primary, db).verify(key)).resolves.toBeNull();
    expect(primary.prepared).toBe(0);
  });
});
