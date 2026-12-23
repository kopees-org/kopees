import {
  LAST_USED_RESOLUTION_MS,
  hashKey,
  looksLikeKopeesKey,
  lookupPrefix,
  timingSafeEqual,
  type ApiKeyKind,
  type KeyStore,
  type VerifiedKey,
} from './keys.js';

/** The slice of Cloudflare KV this cache uses (also easy to fake in tests). */
export interface KvLike {
  get(key: string, options: { type: 'json'; cacheTtl?: number }): Promise<unknown>;
  put(key: string, value: string, options?: { expirationTtl?: number }): Promise<void>;
  delete(key: string): Promise<void>;
}

interface CachedKey {
  keyId: string;
  workspaceId: string;
  kind: ApiKeyKind;
  prefix: string;
  /** SHA-256 of the full key, as stored in the database. The key itself is never cached. */
  hash: string;
  /** When the database last confirmed the key (ms since epoch). */
  checkedAt: number;
}

export const KEY_CACHE_PREFIX = 'apikey:';
/** Entries expire after a day, so every key is re-confirmed against the database daily. */
const ENTRY_TTL_S = 24 * 60 * 60;
/** How long each Cloudflare location may keep an entry in its local cache. */
const EDGE_CACHE_TTL_S = 60;

const isCachedKey = (value: unknown): value is CachedKey => {
  const v = value as Partial<CachedKey> | null;
  return !!v && typeof v.hash === 'string' && typeof v.workspaceId === 'string' && typeof v.prefix === 'string';
};

/**
 * A KeyStore that answers `verify` from Cloudflare KV, which is replicated to every edge
 * location, so apps never wait on the primary database to check their key.
 *
 * - Hit: the presented key's hash must match the cached hash.
 * - Miss: the database decides, and a positive answer is cached for next time.
 * - Every few minutes per key, the database is asked again in the background: that keeps
 *   `last_used_at` current and drops keys revoked elsewhere.
 * - Revoking through this store deletes the entry. Other locations may keep their local
 *   copy for up to a minute, so revocation takes effect everywhere within about 90 s.
 */
export class KvCachedKeyStore implements KeyStore {
  private readonly pending = new Set<Promise<unknown>>();

  constructor(
    private readonly inner: KeyStore,
    private readonly kv: KvLike,
    private readonly now: () => number = () => Date.now(),
  ) {}

  createWorkspace(...args: Parameters<KeyStore['createWorkspace']>) {
    return this.inner.createWorkspace(...args);
  }

  createKey(...args: Parameters<KeyStore['createKey']>) {
    return this.inner.createKey(...args);
  }

  listKeys(...args: Parameters<KeyStore['listKeys']>) {
    return this.inner.listKeys(...args);
  }

  async revokeKey(workspaceId: string, keyId: string, actor: string): Promise<boolean> {
    const record = (await this.inner.listKeys(workspaceId)).find((k) => k.id === keyId);
    const revoked = await this.inner.revokeKey(workspaceId, keyId, actor);
    if (revoked && record) await this.kv.delete(KEY_CACHE_PREFIX + record.prefix);
    return revoked;
  }

  async forgetWorkspace(workspaceId: string): Promise<void> {
    const keys = await this.inner.listKeys(workspaceId);
    await Promise.all(keys.map((k) => this.kv.delete(KEY_CACHE_PREFIX + k.prefix)));
  }

  async verify(key: string): Promise<VerifiedKey | null> {
    if (!looksLikeKopeesKey(key)) return null;
    const cacheKey = KEY_CACHE_PREFIX + lookupPrefix(key);
    const [cached, hash] = await Promise.all([
      this.kv.get(cacheKey, { type: 'json', cacheTtl: EDGE_CACHE_TTL_S }).catch(() => null),
      hashKey(key),
    ]);

    if (isCachedKey(cached) && timingSafeEqual(cached.hash, hash)) {
      if (this.now() - cached.checkedAt > LAST_USED_RESOLUTION_MS) {
        this.background(this.refresh(key, cacheKey, hash));
      }
      return { keyId: cached.keyId, workspaceId: cached.workspaceId, kind: cached.kind, prefix: cached.prefix };
    }

    const verified = await this.inner.verify(key);
    if (verified) this.background(this.store(cacheKey, verified, hash));
    return verified;
  }

  /** Background work started by `verify`; on Cloudflare pass it to `ctx.waitUntil`. */
  drain(): Promise<unknown> {
    return Promise.allSettled([...this.pending]);
  }

  private async refresh(key: string, cacheKey: string, hash: string): Promise<void> {
    const verified = await this.inner.verify(key); // also updates last_used_at
    if (verified) await this.store(cacheKey, verified, hash);
    else await this.kv.delete(cacheKey);
  }

  private store(cacheKey: string, verified: VerifiedKey, hash: string): Promise<void> {
    const entry: CachedKey = { ...verified, hash, checkedAt: this.now() };
    return this.kv.put(cacheKey, JSON.stringify(entry), { expirationTtl: ENTRY_TTL_S });
  }

  private background(work: Promise<unknown>): void {
    const tracked = work.catch((err: unknown) => console.error('[kopees] key cache update failed', err));
    this.pending.add(tracked);
    void tracked.finally(() => this.pending.delete(tracked));
  }
}
