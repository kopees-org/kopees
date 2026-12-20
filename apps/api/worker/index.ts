/**
 * Kopees Edge API on Cloudflare Workers (api.kopees.com).
 *
 * - One Durable Object (`KopeesHub`, singleton "default") runs the full Hono API. It owns
 *   the live MCP <-> Studio workspace, the SSE stream subscribers, published placements
 *   and analytics, so the in-process bridge behaves exactly like the Node dev server.
 * - State is persisted to the Durable Object's SQLite-backed storage and restored on wake.
 * - Published placements are mirrored to KV, so `GET /v1/flows/:placement` (the hot SDK
 *   path) is answered at the edge without waking the Durable Object.
 * - SDK heartbeats from that fast path reach the Durable Object over RPC (throttled per
 *   isolate), so Studio's live "Connect app" check works without slowing flow delivery.
 */
import { DurableObject } from 'cloudflare:workers';
import { Hono } from 'hono';
import { cors } from 'hono/cors';
import type { AnalyticsEvent, Flow, PlacementConfig } from '@kopees/core';
import { createApiApp, flowFetchHeartbeat, respondWithFlow } from '../src/app.js';
import { installKeyOf, type SdkHeartbeat } from '../src/sdkHealth.js';
import { InMemoryFlowRepository, type FlowRepositoryState } from '../src/store.js';
import { DEFAULT_WORKSPACE_ID, WorkspaceRouter } from '../src/tenancy.js';
import { LiveWorkspaceService, type LiveWorkspaceState } from '../src/workspace.js';

export interface Env {
  HUB: DurableObjectNamespace<KopeesHub>;
  FLOWS: KVNamespace;
  /** Set with `wrangler secret put STUDIO_API_KEY`. Required: the API refuses to start without it. */
  STUDIO_API_KEY?: string;
}

const HUB_NAME = 'default';
const KV_PREFIX = 'placement:';
/** Undo history persisted across Durable Object restarts (in-memory history keeps the usual 50). */
const PERSISTED_HISTORY = 20;
/** Analytics events kept in Durable Object storage (matches the in-memory cap). */
const MAX_STORED_EVENTS = 50_000;
/** Each isolate forwards a given install's unchanged heartbeat at most this often. */
const EDGE_HEARTBEAT_INTERVAL_MS = 30_000;

interface RepoHooks {
  onSave(config: PlacementConfig): void;
  onEvents(events: AnalyticsEvent[]): void;
}

class PersistentFlowRepository extends InMemoryFlowRepository {
  constructor(
    initialState: FlowRepositoryState | undefined,
    private readonly hooks: RepoHooks,
  ) {
    super(initialState);
  }

  override async saveFlow(
    placement: string,
    flow: Flow,
    variantId?: string,
    weight?: number,
  ): Promise<PlacementConfig> {
    const config = await super.saveFlow(placement, flow, variantId, weight);
    this.hooks.onSave(config);
    return config;
  }

  override async recordEvents(batch: AnalyticsEvent[]): Promise<void> {
    await super.recordEvents(batch);
    this.hooks.onEvents(batch);
  }
}

export class KopeesHub extends DurableObject<Env> {
  private app: ReturnType<typeof createApiApp> | null = null;
  private router: WorkspaceRouter | null = null;

  constructor(ctx: DurableObjectState, env: Env) {
    super(ctx, env);
    ctx.blockConcurrencyWhile(async () => {
      this.init();
    });
  }

  private init(): void {
    const sql = this.ctx.storage.sql;
    sql.exec(
      'CREATE TABLE IF NOT EXISTS events (id INTEGER PRIMARY KEY AUTOINCREMENT, body TEXT NOT NULL)',
    );
    sql.exec('CREATE TABLE IF NOT EXISTS kv (key TEXT PRIMARY KEY, value TEXT NOT NULL)');

    const readJson = <T>(key: string): T | undefined => {
      const row = sql.exec<{ value: string }>('SELECT value FROM kv WHERE key = ?', key).toArray()[0];
      return row ? (JSON.parse(row.value) as T) : undefined;
    };
    const writeJson = (key: string, value: unknown) => {
      sql.exec(
        'INSERT INTO kv (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value',
        key,
        JSON.stringify(value),
      );
    };

    const placements = readJson<PlacementConfig[]>('placements');
    const events = sql
      .exec<{ body: string }>('SELECT body FROM events ORDER BY id DESC LIMIT ?', MAX_STORED_EVENTS)
      .toArray()
      .reverse()
      .map((r) => JSON.parse(r.body) as AnalyticsEvent);

    const repo = new PersistentFlowRepository(
      placements ? { placements, events } : undefined,
      {
        onSave: (config) => {
          writeJson('placements', repo.exportState().placements);
          // Refresh the edge cache; KV is eventually consistent (typically < 60s globally).
          this.ctx.waitUntil(
            this.env.FLOWS.put(KV_PREFIX + config.placement, JSON.stringify(config)).catch((err) =>
              console.error('KV mirror failed', err),
            ),
          );
        },
        onEvents: (batch) => {
          for (const event of batch) {
            sql.exec('INSERT INTO events (body) VALUES (?)', JSON.stringify(event));
          }
          sql.exec(
            'DELETE FROM events WHERE id <= (SELECT MAX(id) FROM events) - ?',
            MAX_STORED_EVENTS,
          );
        },
      },
    );
    if (!placements) {
      // First boot: persist the seeded demo placement so KV and storage agree.
      writeJson('placements', repo.exportState().placements);
    }

    const wsState = readJson<LiveWorkspaceState>('workspace');
    const workspace = new LiveWorkspaceService(repo, undefined, wsState);
    workspace.setChangeHandler(() => {
      const state = workspace.exportState();
      writeJson('workspace', { ...state, past: state.past.slice(-PERSISTED_HISTORY) });
    });

    // One workspace until D1 lands; API keys (/v1/keys) answer 501 here for now.
    this.router = new WorkspaceRouter({ defaultRepo: repo, defaultLive: workspace });
    this.app = createApiApp({
      router: this.router,
      studioApiKey: this.env.STUDIO_API_KEY,
      requireAuth: true,
    });
  }

  override async fetch(request: Request): Promise<Response> {
    return this.app!.fetch(request);
  }

  /** RPC from the edge fast path: records an SDK heartbeat and notifies connected Studios. */
  async recordSdkHeartbeat(heartbeat: SdkHeartbeat): Promise<void> {
    const services = await this.router!.get(DEFAULT_WORKSPACE_ID);
    await services.health.record(heartbeat);
  }
}

const edge = new Hono<{ Bindings: Env }>();

edge.use('/v1/flows/*', cors({ origin: '*', exposeHeaders: ['ETag', 'X-Flow-Version'] }));

const forwardedHeartbeats = new Map<string, { at: number; signature: string }>();

/** True when this isolate should forward the heartbeat (new, changed, or 30s since the last). */
function shouldForward(h: SdkHeartbeat, now: number): boolean {
  const key = installKeyOf(h);
  const signature = `${h.status}|${h.flowVersion}|${h.variantId}`;
  const last = forwardedHeartbeats.get(key);
  if (last && last.signature === signature && now - last.at < EDGE_HEARTBEAT_INTERVAL_MS) return false;
  if (forwardedHeartbeats.size >= 2_000) forwardedHeartbeats.clear();
  forwardedHeartbeats.set(key, { at: now, signature });
  return true;
}

// Hot SDK path: serve published flows straight from KV at the edge.
edge.get('/v1/flows/:placement', async (c, next) => {
  // Requests with a Kopees API key go to the Durable Object, which verifies keys.
  const key = c.req.header('X-API-Key') ?? c.req.header('Authorization') ?? '';
  if (/kp_(sec|pub)_/.test(key)) return next();

  const cached = await c.env.FLOWS.get<PlacementConfig>(KV_PREFIX + c.req.param('placement'), {
    type: 'json',
    cacheTtl: 30,
  });
  if (!cached) return next(); // Not mirrored yet: fall through to the Durable Object.
  const response = respondWithFlow(c, cached);

  const heartbeat = flowFetchHeartbeat(c, response, null);
  if (heartbeat && shouldForward(heartbeat, Date.now())) {
    const stub = c.env.HUB.get(c.env.HUB.idFromName(HUB_NAME));
    c.executionCtx.waitUntil(
      stub.recordSdkHeartbeat(heartbeat).catch((err: unknown) => console.error('SDK heartbeat failed', err)),
    );
  }
  return response;
});

// Everything else (and KV misses) goes to the singleton Durable Object.
edge.all('*', (c) => {
  if (!c.env.STUDIO_API_KEY) {
    return c.json({ error: 'Server misconfigured: STUDIO_API_KEY secret is not set' }, 500);
  }
  const stub = c.env.HUB.get(c.env.HUB.idFromName(HUB_NAME));
  return stub.fetch(c.req.raw);
});

export default edge;
