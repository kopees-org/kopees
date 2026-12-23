/**
 * Workspace API keys.
 *
 * - `kp_sec_…` secret keys: Studio, MCP and publishing. Keep them on servers and laptops.
 * - `kp_pub_…` publishable keys: shipped inside mobile apps. They can only read published
 *   flows (`GET /v1/flows/:placement`) and send analytics (`POST /v1/events`).
 *
 * Only a SHA-256 hash of each key is stored. Keys carry ~190 bits of randomness, so a
 * fast hash is enough (no password hashing needed). The first characters (`prefix`) are
 * stored in clear as the lookup id and shown in Studio so people can tell keys apart.
 *
 * Web Crypto only: this file runs on Node and in the Cloudflare Worker.
 */

import { newWorkspaceId, type Region } from './regions.js';
export type ApiKeyKind = 'secret' | 'publishable';

export const KEY_PREFIX_BY_KIND: Record<ApiKeyKind, string> = {
  secret: 'kp_sec_',
  publishable: 'kp_pub_',
};

/** Random characters after the `kp_xxx_` tag. 32 base62 chars ≈ 190 bits. */
const KEY_RANDOM_LENGTH = 32;
/** Characters of the key stored in clear as its lookup id (tag + 9 random chars). */
const LOOKUP_PREFIX_LENGTH = 16;
const BASE62 = '0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz';

export interface ApiKeyRecord {
  id: string;
  workspaceId: string;
  kind: ApiKeyKind;
  /** Public lookup id, e.g. `kp_pub_exampleid`. Safe to display. */
  prefix: string;
  name: string | null;
  createdAt: string;
  lastUsedAt: string | null;
  revokedAt: string | null;
}

export interface CreatedApiKey {
  record: ApiKeyRecord;
  /** The full key. Returned once at creation; only its hash is stored. */
  key: string;
}

export interface VerifiedKey {
  keyId: string;
  workspaceId: string;
  kind: ApiKeyKind;
  prefix: string;
}

export interface WorkspaceRecord {
  id: string;
  name: string;
  slug: string;
}

/**
 * Storage for workspaces and their keys. Implementations: InMemoryKeyStore (dev and tests)
 * and SqlKeyStore (SQLite on Node, Cloudflare D1 in production).
 */
export interface KeyStore {
  createWorkspace(name: string, actor?: string, region?: Region | null): Promise<WorkspaceRecord>;
  createKey(workspaceId: string, kind: ApiKeyKind, name: string | null, actor: string): Promise<CreatedApiKey>;
  listKeys(workspaceId: string): Promise<ApiKeyRecord[]>;
  /** Returns false when the key doesn't exist in this workspace. Revoking twice is a no-op. */
  revokeKey(workspaceId: string, keyId: string, actor: string): Promise<boolean>;
  /** Resolves a full key to its workspace, or null if it is unknown or revoked. */
  verify(key: string): Promise<VerifiedKey | null>;
  /** Drops a closed workspace's keys from a cache in front of the store, if there is one. */
  forgetWorkspace?(workspaceId: string): Promise<void>;
}

/** True for strings shaped like a Kopees key (`kp_sec_…` or `kp_pub_…`). */
export function looksLikeKopeesKey(value: string): boolean {
  return /^kp_(sec|pub)_[0-9A-Za-z]{20,64}$/.test(value);
}

export function kindOfKey(value: string): ApiKeyKind | null {
  if (value.startsWith(KEY_PREFIX_BY_KIND.secret)) return 'secret';
  if (value.startsWith(KEY_PREFIX_BY_KIND.publishable)) return 'publishable';
  return null;
}

export function lookupPrefix(key: string): string {
  return key.slice(0, LOOKUP_PREFIX_LENGTH);
}

export function randomString(length: number): string {
  // Rejection sampling keeps every base62 character equally likely.
  const out: string[] = [];
  while (out.length < length) {
    const bytes = crypto.getRandomValues(new Uint8Array(length * 2));
    for (const byte of bytes) {
      if (byte < 248 && out.length < length) out.push(BASE62[byte % 62]!);
    }
  }
  return out.join('');
}

export function generateKey(kind: ApiKeyKind): string {
  return KEY_PREFIX_BY_KIND[kind] + randomString(KEY_RANDOM_LENGTH);
}

export async function hashKey(key: string): Promise<string> {
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(key));
  return Array.from(new Uint8Array(digest), (b) => b.toString(16).padStart(2, '0')).join('');
}

/** Constant-time string comparison (for hashes and the legacy workspace key). */
export function timingSafeEqual(a: string, b: string): boolean {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) {
    diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  }
  return diff === 0;
}

export function newId(tag: string): string {
  return `${tag}_${randomString(20)}`;
}

export function slugify(name: string): string {
  const base = name
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 40);
  return `${base || 'workspace'}-${randomString(6).toLowerCase()}`;
}

/** `last_used_at` is refreshed at most this often per key, so verification stays read-mostly. */
export const LAST_USED_RESOLUTION_MS = 5 * 60_000;

interface StoredKey extends ApiKeyRecord {
  hash: string;
}

/** Keys and workspaces in memory (development without DATABASE_PATH, and tests). */
export class InMemoryKeyStore implements KeyStore {
  private workspaces = new Map<string, WorkspaceRecord>([
    ['default', { id: 'default', name: 'Default workspace', slug: 'default' }],
  ]);
  private keys = new Map<string, StoredKey>();
  private closed = new Set<string>();

  /** Keys of a closed workspace don't work. */
  setOpen(workspaceId: string, open: boolean): void {
    if (open) this.closed.delete(workspaceId);
    else this.closed.add(workspaceId);
  }

  async createWorkspace(name: string, _actor?: string, region?: Region | null): Promise<WorkspaceRecord> {
    const record = { id: newWorkspaceId(region), name, slug: slugify(name) };
    this.workspaces.set(record.id, record);
    return record;
  }

  async createKey(workspaceId: string, kind: ApiKeyKind, name: string | null, _actor?: string): Promise<CreatedApiKey> {
    if (!this.workspaces.has(workspaceId)) throw new Error(`Unknown workspace: ${workspaceId}`);
    let key = generateKey(kind);
    while ([...this.keys.values()].some((k) => k.prefix === lookupPrefix(key))) key = generateKey(kind);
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
    this.keys.set(record.id, { ...record, hash: await hashKey(key) });
    return { record, key };
  }

  async listKeys(workspaceId: string): Promise<ApiKeyRecord[]> {
    return [...this.keys.values()]
      .filter((k) => k.workspaceId === workspaceId)
      .map(({ hash: _hash, ...record }) => ({ ...record }));
  }

  async revokeKey(workspaceId: string, keyId: string, _actor?: string): Promise<boolean> {
    const stored = this.keys.get(keyId);
    if (!stored || stored.workspaceId !== workspaceId) return false;
    stored.revokedAt ??= new Date().toISOString();
    return true;
  }

  async verify(key: string): Promise<VerifiedKey | null> {
    if (!looksLikeKopeesKey(key)) return null;
    const prefix = lookupPrefix(key);
    const stored = [...this.keys.values()].find((k) => k.prefix === prefix);
    if (!stored || stored.revokedAt || this.closed.has(stored.workspaceId)) return null;
    if (!timingSafeEqual(stored.hash, await hashKey(key))) return null;
    stored.lastUsedAt = new Date().toISOString();
    return { keyId: stored.id, workspaceId: stored.workspaceId, kind: stored.kind, prefix: stored.prefix };
  }
}
