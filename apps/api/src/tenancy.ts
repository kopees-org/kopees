/**
 * Multi-workspace routing: turns the caller's key into a workspace and that workspace's
 * services (published flows, the live Studio draft, SDK health).
 *
 * Self-hosted Kopees is one workspace, `default`, and requests without a key go there.
 * That keeps every existing app and the zero-config dev setup working unchanged.
 */
import { InMemoryFlowRepository, type FlowRepository } from './store.js';
import { FlowLibrary } from './flowLibrary.js';
import type { LiveWorkspaceService } from './workspace.js';
import { SdkHealthMonitor } from './sdkHealth.js';
import { kindOfKey, looksLikeKopeesKey, timingSafeEqual, type ApiKeyKind, type KeyStore, type VerifiedKey } from './keys.js';

export const DEFAULT_WORKSPACE_ID = 'default';

export interface WorkspaceServices {
  id: string;
  repo: FlowRepository;
  /** Every flow of the workspace, each with its own draft. */
  flows: FlowLibrary;
  /** The current flow's draft: what requests that don't name a draft work on. */
  readonly live: LiveWorkspaceService;
  health: SdkHealthMonitor;
}

export interface WorkspaceRouterOptions {
  /**
   * The workspace whose services are passed in below. `default` (self-hosting, keyless
   * requests) unless a Cloudflare Durable Object serves one specific workspace.
   */
  workspaceId?: string;
  /** Services for that workspace. */
  defaultRepo: FlowRepository;
  defaultLive?: LiveWorkspaceService;
  /** The workspace's flow library, when it's kept in storage (Durable Object). Replaces `defaultLive`. */
  defaultFlows?: FlowLibrary;
  /** Opens another workspace's repository. Without it, only `default` exists. */
  openRepo?: (workspaceId: string) => Promise<FlowRepository>;
}

/** Lazily creates and caches one set of services per workspace. */
export class WorkspaceRouter {
  private services = new Map<string, Promise<WorkspaceServices>>();

  constructor(private readonly options: WorkspaceRouterOptions) {
    const id = options.workspaceId ?? DEFAULT_WORKSPACE_ID;
    this.services.set(
      id,
      Promise.resolve(this.build(id, options.defaultRepo, options.defaultFlows ?? new FlowLibrary(options.defaultRepo, options.defaultLive))),
    );
  }

  get(workspaceId: string): Promise<WorkspaceServices> {
    let services = this.services.get(workspaceId);
    if (!services) {
      const open = this.options.openRepo;
      if (!open) return Promise.reject(new UnknownWorkspaceError(workspaceId));
      services = open(workspaceId).then((repo) => this.build(workspaceId, repo, new FlowLibrary(repo)));
      // Don't cache a failure: the next request retries.
      services.catch(() => this.services.delete(workspaceId));
      this.services.set(workspaceId, services);
    }
    return services;
  }

  /** Lets go of an erased workspace's services. */
  forget(workspaceId: string): void {
    this.services.delete(workspaceId);
  }

  private build(id: string, repo: FlowRepository, flows: FlowLibrary): WorkspaceServices {
    const health = new SdkHealthMonitor(repo, (install) => flows.notify({ type: 'sdk_heartbeat', install }));
    return {
      id,
      repo,
      flows,
      get live() {
        return flows.current;
      },
      health,
    };
  }
}

/** This server (or Durable Object) doesn't serve the requested workspace. */
export class UnknownWorkspaceError extends Error {
  constructor(readonly workspaceId: string) {
    super(`Unknown workspace: ${workspaceId}`);
    this.name = 'UnknownWorkspaceError';
  }
}

/** In-memory workspaces for development and tests: new workspaces start empty (no demo flow). */
export function inMemoryWorkspaceRepo(): Promise<FlowRepository> {
  return Promise.resolve(new InMemoryFlowRepository({ placements: [], events: [] }));
}

export type Caller =
  | {
      ok: true;
      workspaceId: string;
      /** `session`: a signed-in Studio user, allowed what a secret key is in their workspaces. */
      kind: ApiKeyKind | 'none' | 'session';
      keyPrefix: string | null;
      userId?: string;
      /** Of a signed-in user. */
      role?: 'owner' | 'admin' | 'member';
    }
  | { ok: false; reason: 'invalid_key' };

/** Verified keys are cached briefly so the hot SDK path doesn't hit the database every time. */
const KEY_CACHE_TTL_MS = 30_000;
const KEY_CACHE_MAX = 1_000;

export class CallerResolver {
  private cache = new Map<string, { at: number; verified: VerifiedKey | null }>();

  constructor(
    private readonly keys: KeyStore | undefined,
    /** The workspace key from STUDIO_API_KEY: a secret key for the `default` workspace. */
    private readonly legacyKey: string,
  ) {}

  /**
   * - No key: the `default` workspace, unauthenticated (`kind: 'none'`).
   * - STUDIO_API_KEY: `default`, secret.
   * - `kp_…` keys: their workspace and kind, or `invalid_key` if unknown or revoked.
   * - Any other string is treated like no key, as before API keys existed, so older
   *   clients that send a stale value to public routes keep working. Private routes
   *   still reject them when auth is required.
   */
  async resolve(key: string): Promise<Caller> {
    if (!key) return { ok: true, workspaceId: DEFAULT_WORKSPACE_ID, kind: 'none', keyPrefix: null };
    if (timingSafeEqual(key, this.legacyKey)) {
      return { ok: true, workspaceId: DEFAULT_WORKSPACE_ID, kind: 'secret', keyPrefix: null };
    }
    if (!kindOfKey(key)) return { ok: true, workspaceId: DEFAULT_WORKSPACE_ID, kind: 'none', keyPrefix: null };
    if (!looksLikeKopeesKey(key) || !this.keys) return { ok: false, reason: 'invalid_key' };

    const verified = await this.verifyCached(key);
    if (!verified) return { ok: false, reason: 'invalid_key' };
    return { ok: true, workspaceId: verified.workspaceId, kind: verified.kind, keyPrefix: verified.prefix };
  }

  /** Drops a key from this process's cache, e.g. right after it is revoked. */
  forget(prefix: string): void {
    for (const [key] of this.cache) {
      if (key.startsWith(prefix)) this.cache.delete(key);
    }
  }

  private async verifyCached(key: string): Promise<VerifiedKey | null> {
    const now = Date.now();
    const hit = this.cache.get(key);
    if (hit && now - hit.at < KEY_CACHE_TTL_MS) return hit.verified;
    const verified = await this.keys!.verify(key);
    if (this.cache.size >= KEY_CACHE_MAX) this.cache.clear();
    this.cache.set(key, { at: now, verified });
    return verified;
  }
}
