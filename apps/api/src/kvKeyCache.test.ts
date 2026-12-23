import { describe, expect, it } from 'vitest';
import { InMemoryKeyStore, LAST_USED_RESOLUTION_MS, type KeyStore } from './keys.js';
import { KEY_CACHE_PREFIX, KvCachedKeyStore, type KvLike } from './kvKeyCache.js';

class FakeKv implements KvLike {
  data = new Map<string, string>();
  gets = 0;
  async get(key: string) {
    this.gets++;
    const v = this.data.get(key);
    return v ? JSON.parse(v) : null;
  }
  async put(key: string, value: string) {
    this.data.set(key, value);
  }
  async delete(key: string) {
    this.data.delete(key);
  }
}

/** Counts how often the database is asked. */
function counting(inner: KeyStore) {
  const calls = { verify: 0 };
  const store: KeyStore = {
    createWorkspace: (...a) => inner.createWorkspace(...a),
    createKey: (...a) => inner.createKey(...a),
    listKeys: (...a) => inner.listKeys(...a),
    revokeKey: (...a) => inner.revokeKey(...a),
    verify: (key) => {
      calls.verify++;
      return inner.verify(key);
    },
  };
  return { store, calls };
}

async function setup() {
  const base = new InMemoryKeyStore();
  const ws = await base.createWorkspace('Acme');
  const { store, calls } = counting(base);
  const kv = new FakeKv();
  let t = 1_000_000;
  const cached = new KvCachedKeyStore(store, kv, () => t);
  const created = await cached.createKey(ws.id, 'publishable', 'iOS', 'test');
  return { cached, kv, calls, ws, created, advance: (ms: number) => (t += ms) };
}

describe('KvCachedKeyStore', () => {
  it('asks the database once, then answers from KV without storing the key itself', async () => {
    const { cached, kv, calls, ws, created } = await setup();
    const first = await cached.verify(created.key);
    await cached.drain();
    expect(first).toMatchObject({ workspaceId: ws.id, kind: 'publishable' });
    expect(calls.verify).toBe(1);

    const stored = [...kv.data.values()][0]!;
    expect(stored).not.toContain(created.key);
    expect([...kv.data.keys()][0]).toBe(KEY_CACHE_PREFIX + created.record.prefix);

    expect(await cached.verify(created.key)).toEqual(first);
    expect(calls.verify).toBe(1);
  });

  it('rejects a different key with the same lookup prefix, and unknown keys', async () => {
    const { cached, created } = await setup();
    await cached.verify(created.key);
    await cached.drain();
    const forged = created.key.slice(0, -4) + (created.key.endsWith('AAAA') ? 'BBBB' : 'AAAA');
    expect(await cached.verify(forged)).toBeNull();
    expect(await cached.verify('kp_pub_' + 'x'.repeat(32))).toBeNull();
    expect(await cached.verify('not-a-key')).toBeNull();
  });

  it('re-checks the database in the background every few minutes, and drops revoked keys', async () => {
    const { cached, calls, created, ws, advance, kv } = await setup();
    await cached.verify(created.key);
    await cached.drain();

    advance(LAST_USED_RESOLUTION_MS + 1);
    expect(await cached.verify(created.key)).not.toBeNull(); // served from cache…
    await cached.drain();
    expect(calls.verify).toBe(2); // …while the database is asked in the background

    // Revoked directly in the database (another instance): the next refresh removes it.
    const base = (cached as unknown as { inner: KeyStore }).inner;
    await base.revokeKey(ws.id, created.record.id, 'test');
    advance(LAST_USED_RESOLUTION_MS + 1);
    await cached.verify(created.key);
    await cached.drain();
    expect(kv.data.size).toBe(0);
    expect(await cached.verify(created.key)).toBeNull();
  });

  it('deletes the cache entry when a key is revoked through it', async () => {
    const { cached, kv, ws, created } = await setup();
    await cached.verify(created.key);
    await cached.drain();
    expect(kv.data.size).toBe(1);
    expect(await cached.revokeKey(ws.id, created.record.id, 'test')).toBe(true);
    expect(kv.data.size).toBe(0);
    expect(await cached.verify(created.key)).toBeNull();
  });

  it("drops every key of a workspace that closes, and no other workspace's", async () => {
    const { cached, kv, ws, created } = await setup();
    const other = await cached.createWorkspace('Other');
    const theirs = await cached.createKey(other.id, 'secret', null, 'test');
    await cached.verify(created.key);
    await cached.verify(theirs.key);
    await cached.drain();
    await cached.forgetWorkspace(ws.id);
    expect([...kv.data.keys()]).toEqual([KEY_CACHE_PREFIX + theirs.record.prefix]);
  });

  it('falls back to the database when KV fails', async () => {
    const { cached, calls, created } = await setup();
    const broken = new KvCachedKeyStore(
      (cached as unknown as { inner: KeyStore }).inner,
      { get: async () => { throw new Error('kv down'); }, put: async () => {}, delete: async () => {} },
    );
    expect(await broken.verify(created.key)).not.toBeNull();
    expect(calls.verify).toBeGreaterThan(0);
  });
});
