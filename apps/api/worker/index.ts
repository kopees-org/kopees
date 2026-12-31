/**
 * Kopees Edge API on Cloudflare Workers (api.kopees.com).
 *
 * - One Durable Object (`KopeesHub`) per workspace runs the full Hono API for that
 *   workspace: the live MCP <-> Studio draft, SSE subscribers, published placements and
 *   analytics. Its state is persisted to the object's SQLite-backed storage.
 * - The edge Worker turns the caller's key into a workspace and forwards the request to
 *   that workspace's object. Keyless requests and STUDIO_API_KEY go to `default`.
 * - Workspaces and API keys live in D1 (`DB` binding). Without that binding the Worker
 *   serves a single workspace, `default`, exactly as before.
 * - Published placements are mirrored to KV, keyed per workspace, so `GET /v1/flows/:placement`
 *   (the hot SDK path) is answered at the edge without waking a Durable Object.
 * - With the optional EVENTS queue and ARCHIVE bucket, `POST /v1/events` is answered at the edge
 *   too: a queue consumer counts the events in the workspace's object and archives them to R2.
 *   Without them the object counts the events itself (see docs/adr/0001-analytics-store.md).
 * - SDK heartbeats from that fast path reach the workspace's object over RPC (throttled per
 *   isolate), so Studio's live "Connect app" check works without slowing flow delivery.
 */
import { DurableObject } from 'cloudflare:workers';
import { Hono, type Context } from 'hono';
import { bodyLimit } from 'hono/body-limit';
import { cors } from 'hono/cors';
import type { CampaignName, FlowLink } from '../src/campaigns.js';
import type { FlowTest } from '../src/flowTests.js';
import type { CampaignCount, DailyCount, FunnelCount, FunnelPlatform, PlacementChange } from '../src/funnel.js';
import { CURRENT_SCHEMA_VERSION, type AnalyticsEvent, type CampaignRule, type Flow, type PlacementConfig } from '@kopees/core';
import { MCP_TOOL_CATALOG } from '@kopees/mcp';
import {
  DEFAULT_AGENT_MODEL,
  InMemoryAgentChatStore,
  InMemoryAgentMemoryStore,
  InMemoryAgentUsageStore,
  SqlAgentChatStore,
  SqlAgentMemoryStore,
  SqlAgentUsageStore,
  agentFromEnv,
  type AgentEnv,
} from '../src/agent/index.js';
import { adminEmailFrom, createAdminApp, isAiPaused } from '../src/admin/index.js';
import { SqlBillingStore, billingFromEnv, type BillingEnv } from '../src/billing/index.js';
import {
  MAX_EVENTS_BODY_BYTES,
  createApiApp,
  eventHeartbeats,
  flowFetchHeartbeat,
  readEvents,
  requestedWorkspace,
  respondWithFlow,
} from '../src/app.js';
import {
  consumeBatches,
  deleteArchivedEvents,
  expireArchive,
  keepFailedBatches,
  olderEventFiles,
  recountFailedBatches,
  retentionDays,
  toQueuedBatches,
  workspaceOfKey,
  type ArchiveFolders,
  type CountedEvent,
  type PipelineSteps,
  type QueuedBatch,
} from '../src/eventPipeline.js';
import { DELETED_WITHIN_MS, PeopleToDelete, type RewritableFiles } from '../src/deletePerson.js';
import { registerStudioSpeed } from '../src/studioSpeed.js';
import { ServerTiming } from '../src/serverTiming.js';
import {
  SessionResolver,
  isAuthRoute,
  readSessionCookie,
  type AuthOptions,
  type OAuthClient,
} from '../src/auth.js';
import { SqlitePeopleLedger } from '../src/peopleLedger.js';
import { partOf, respondWithFile, type FileStore } from '../src/files.js';
import { IconPictures, respondWithIcon } from '../src/icons.js';
import iconRenderer from '@resvg/resvg-wasm/index_bg.wasm';
import { R2FileStore } from './r2Files.js';
import { isRegion, regionOf, type Region } from '../src/regions.js';
import { SqlBrandStore } from '../src/brand.js';
import { MemoryRateLimiter, RATE_RULES, defaultClientIp, rateLimit } from '../src/rateLimit.js';
import { SqlAuthStore } from '../src/db/sqlAuthStore.js';
import { SqlKeyStore } from '../src/db/sqlKeyStore.js';
import type { SqlDatabase } from '../src/db/sql.js';
import { kindOfKey } from '../src/keys.js';
import { mailerFromEnv, type EmailBinding } from '../src/mailer.js';
import { KvCachedKeyStore } from '../src/kvKeyCache.js';
import { installKeyOf, type SdkHeartbeat } from '../src/sdkHealth.js';
import { KEPT_VERSIONS, campaignKey, dailyKey, versionKey, InMemoryFlowRepository, type ChangedCounts, type DeletedPerson, type FlowRepository, type FlowRepositoryState, type TrafficSplit } from '../src/store.js';
import { FlowLibrary, MAIN_DRAFT_ID, type FlowLibraryIndex } from '../src/flowLibrary.js';
import { CallerResolver, DEFAULT_WORKSPACE_ID, WorkspaceRouter } from '../src/tenancy.js';
import { eraseDueWorkspaces } from '../src/erase.js';
import { LiveWorkspaceService, type LiveWorkspaceState } from '../src/workspace.js';

/** AgentEnv adds the Studio AI agent's settings: ANTHROPIC_API_KEY (secret), AGENT_MODEL, AGENT_EFFORT, AGENT_DAILY_LIMIT. BillingEnv adds Stripe's. */
export interface Env extends AgentEnv, BillingEnv {
  HUB: DurableObjectNamespace<KopeesHub>;
  FLOWS: KVNamespace;
  /**
   * Regions a new workspace can choose, such as "eu,us,apac". Empty: no choice. `eu` and `us`
   * need the bindings below, created with that jurisdiction. See docs/DEPLOY_CLOUDFLARE.md.
   */
  REGIONS?: string;
  FLOWS_EU?: KVNamespace;
  FLOWS_US?: KVNamespace;
  EVENTS_EU?: Queue<QueuedBatch>;
  EVENTS_US?: Queue<QueuedBatch>;
  ARCHIVE_EU?: R2Bucket;
  ARCHIVE_US?: R2Bucket;
  /** Uploaded pictures and animations. Optional: without the bucket for a workspace's region, uploads are off there. */
  FILES?: R2Bucket;
  FILES_EU?: R2Bucket;
  FILES_US?: R2Bucket;
  /** Analytics queue and raw event archive. Optional, but only together. */
  EVENTS?: Queue<QueuedBatch>;
  ARCHIVE?: R2Bucket;
  /** Days to keep raw events in ARCHIVE. Empty keeps them until someone deletes them. */
  EVENT_RETENTION_DAYS?: string;
  /** Workspaces and API keys. Optional: without it the Worker serves only `default`. */
  DB?: D1Database;
  /** Set with `wrangler secret put STUDIO_API_KEY`. Required: the API refuses to start without it. */
  STUDIO_API_KEY?: string;
  /** Sign-in (needs DB). Client ids are vars; secrets via `wrangler secret put`. */
  GITHUB_CLIENT_ID?: string;
  GITHUB_CLIENT_SECRET?: string;
  GOOGLE_CLIENT_ID?: string;
  GOOGLE_CLIENT_SECRET?: string;
  /** Studio's origin, e.g. https://app.kopees.com: where sign-in returns, and the CORS origin allowed cookies. */
  STUDIO_URL?: string;
  /** The one address that can open the admin of the whole server (docs/ADMIN.md). Empty: no admin. */
  ADMIN_EMAIL?: string;
  /** This API's public origin, e.g. https://api.kopees.com (OAuth redirect URIs). */
  AUTH_BASE_URL?: string;
  /** Sign-in codes and invites by email: a Cloudflare Email Service binding and the sender address. Optional. */
  EMAIL?: EmailBinding;
  EMAIL_FROM?: string;
}

function oauthClient(id: string | undefined, secret: string | undefined): OAuthClient | undefined {
  return id && secret ? { clientId: id, clientSecret: secret } : undefined;
}

/** The stores that hold a workspace's data, next to its Durable Object. */
interface Stores {
  flows: KVNamespace;
  events?: Queue<QueuedBatch>;
  archive?: R2Bucket;
}

/** A region's stores, or null when one is missing: its data must never end up somewhere else. */
function regionalStores(env: Env, region: Region | null): Stores | null {
  const shared: Stores = { flows: env.FLOWS, events: env.EVENTS, archive: env.ARCHIVE };
  if (region !== 'eu' && region !== 'us') return shared;
  const [flows, events, archive] =
    region === 'eu' ? [env.FLOWS_EU, env.EVENTS_EU, env.ARCHIVE_EU] : [env.FLOWS_US, env.EVENTS_US, env.ARCHIVE_US];
  if (!flows || (shared.events && shared.archive && !(events && archive))) return null;
  return { flows, events, archive };
}

function storesFor(env: Env, workspaceId: string): Stores {
  const region = regionOf(workspaceId);
  const stores = regionalStores(env, region);
  if (!stores) throw new Error(`The bindings for region "${region}" are missing`);
  return stores;
}

/** Where a workspace's uploads go. Never the shared bucket for a workspace that has a region of its own. */
function filesFor(env: Env, workspaceId: string): FileStore | undefined {
  const region = regionOf(workspaceId);
  const bucket = region === 'eu' ? env.FILES_EU : region === 'us' ? env.FILES_US : env.FILES;
  return bucket && new R2FileStore(bucket);
}

/** The regions in REGIONS that have all their bindings. */
function regionsOf(env: Env): Region[] {
  const wanted = (env.REGIONS ?? '').split(',').map((r) => r.trim()).filter(Boolean);
  return wanted.filter((region): region is Region => {
    const ready = isRegion(region) && regionalStores(env, region) !== null;
    if (!ready) console.error(`REGIONS lists "${region}", but it isn't set up`);
    return ready;
  });
}

/** Sign-in settings, or undefined when there's no D1 or no way to sign in configured. */
function authOptionsFor(env: Env): AuthOptions | undefined {
  if (!env.DB) return undefined;
  const providers = {
    github: oauthClient(env.GITHUB_CLIENT_ID, env.GITHUB_CLIENT_SECRET),
    google: oauthClient(env.GOOGLE_CLIENT_ID, env.GOOGLE_CLIENT_SECRET),
  };
  const mailer = mailerFromEnv(env);
  if (!providers.github && !providers.google && !mailer) return undefined;
  return {
    store: new SqlAuthStore(asSqlDatabase(env.DB)),
    providers,
    baseUrl: env.AUTH_BASE_URL,
    studioUrl: env.STUDIO_URL,
    regions: regionsOf(env),
    mailer,
    adminEmail: adminEmailFrom(env.ADMIN_EMAIL),
  };
}

/** Set by the edge Worker on every request it forwards; clients can't choose it. */
const WORKSPACE_HEADER = 'X-Kopees-Workspace-Id';
/** Undo history persisted across Durable Object restarts (in-memory history keeps the usual 50). */
const PERSISTED_HISTORY = 20;
/** Raw events kept in Durable Object storage when there's no archive. */
const MAX_STORED_EVENTS = 50_000;
/** Older raw events moved to the archive at a time. */
const MOVE_EVENTS_AT_ONCE = 5_000;
/** How long background work waits after a failure. */
const RETRY_WORK_MS = 600_000;
/** Each isolate forwards a given install's unchanged heartbeat at most this often. */
const EDGE_HEARTBEAT_INTERVAL_MS = 30_000;

/**
 * KV key of a published placement. `default` keeps the original `placement:<name>` keys,
 * so flows published before workspaces existed keep being served from the edge.
 */
export function kvKeyFor(workspaceId: string, placement: string): string {
  return workspaceId === DEFAULT_WORKSPACE_ID ? `placement:${placement}` : `ws:${workspaceId}:placement:${placement}`;
}

/** The Durable Object name of a workspace. `default` keeps its original object and data. */
function hubName(workspaceId: string): string {
  return workspaceId === DEFAULT_WORKSPACE_ID ? 'default' : `ws:${workspaceId}`;
}

function asSqlDatabase(db: D1Database): SqlDatabase {
  // D1Database has the API shape SqlDatabase describes (src/db/sql.ts).
  return db as unknown as SqlDatabase;
}

/** This object's own storage as a SqlDatabase, holding the tables of migrations/0005, 0018, 0019 and 0024. */
function objectDatabase(sql: SqlStorage): SqlDatabase {
  sql.exec(
    `CREATE TABLE IF NOT EXISTS agent_memory (
       workspace_id TEXT NOT NULL, path TEXT NOT NULL, content TEXT NOT NULL, updated_at TEXT NOT NULL,
       PRIMARY KEY (workspace_id, path)
     );
     CREATE TABLE IF NOT EXISTS brand_assets (
       workspace_id TEXT NOT NULL, file TEXT NOT NULL, role TEXT NOT NULL, name TEXT NOT NULL, note TEXT NOT NULL,
       width INTEGER, height INTEGER, added_at TEXT NOT NULL, details TEXT NOT NULL DEFAULT '{}',
       PRIMARY KEY (workspace_id, file)
     )`,
  );
  // Objects from before migration 0024 have the table without this column.
  if (!sql.exec('PRAGMA table_info(brand_assets)').toArray().some((column) => column.name === 'details')) {
    sql.exec("ALTER TABLE brand_assets ADD COLUMN details TEXT NOT NULL DEFAULT '{}'");
  }
  sql.exec(
    `CREATE TABLE IF NOT EXISTS agent_chats (
       workspace_id TEXT NOT NULL, id TEXT NOT NULL, draft_id TEXT NOT NULL, title TEXT NOT NULL, turns_json TEXT NOT NULL,
       turn_count INTEGER NOT NULL, created_at TEXT NOT NULL, updated_at TEXT NOT NULL, PRIMARY KEY (workspace_id, id)
     )`,
  );
  const prepare = (query: string, params: SqlStorageValue[] = []) => {
    const run = () => ({ results: sql.exec(query, ...params).toArray() });
    return {
      bind: (...values: SqlStorageValue[]) => prepare(query, values),
      all: async () => run(),
      run: async () => run(),
      first: async () => run().results[0] ?? null,
    };
  };
  return { prepare } as unknown as SqlDatabase;
}

const agentContent = (db: SqlDatabase) => ({ memory: new SqlAgentMemoryStore(db), chats: new SqlAgentChatStore(db) });

/**
 * Read-only access through the nearest D1 read replica. Each statement opens its own
 * `first-unconstrained` session, so it runs wherever is closest. Until read replication is
 * turned on for the database (see docs/DEPLOY_CLOUDFLARE.md), every query goes to the
 * primary as before. Callers check misses on the primary themselves: a replica can lag a
 * write by a moment.
 */
function replicaReadsOf(db: D1Database): SqlDatabase {
  if (typeof db.withSession !== 'function') return asSqlDatabase(db);
  const readOnly = (): never => {
    throw new Error('Replica reads are read-only: write through the primary database');
  };
  return {
    prepare: (sql) => (db.withSession('first-unconstrained') as unknown as SqlDatabase).prepare(sql),
    batch: async () => readOnly(),
    exec: async () => readOnly(),
  };
}

interface RepoHooks {
  onSave(config: PlacementConfig): void;
  onEvents(events: AnalyticsEvent[]): void;
  onCounts(changed: ChangedCounts): void;
  onTests(tests: FlowTest[]): void;
  onCampaignNames(names: CampaignName[]): void;
  onLinks(links: FlowLink[]): void;
  onVersion(flow: Flow): void;
  readVersion(key: string): Flow | undefined;
  /** Deletes stored and archived raw events. */
  onDeleteRawEvents(): Promise<void>;
  onDeletePerson(userId: string): DeletedPerson;
  /** Runs `write` in one transaction. */
  save(write: () => void): void;
}

class PersistentFlowRepository extends InMemoryFlowRepository {
  constructor(
    initialState: FlowRepositoryState | undefined,
    private readonly hooks: RepoHooks,
    people: SqlitePeopleLedger,
  ) {
    super(initialState, { people, keepEvents: false });
  }

  override async deleteRawEvents(): Promise<void> {
    await super.deleteRawEvents();
    await this.hooks.onDeleteRawEvents();
  }

  override async deletePerson(userId: string): Promise<DeletedPerson> {
    const { found } = await super.deletePerson(userId);
    const stored = this.hooks.onDeletePerson(userId);
    return { ...stored, found: found || stored.found };
  }

  protected override save(write: () => void): void {
    this.hooks.save(write);
  }

  override async saveFlow(
    placement: string,
    flow: Flow,
    variantId?: string,
    weight?: number,
    by?: string,
  ): Promise<PlacementConfig> {
    const config = await super.saveFlow(placement, flow, variantId, weight, by);
    this.hooks.onSave(config);
    return config;
  }

  override async setTraffic(placement: string, traffic: TrafficSplit): Promise<PlacementConfig> {
    const config = await super.setTraffic(placement, traffic);
    this.hooks.onSave(config);
    return config;
  }

  override async setCampaigns(placement: string, campaigns: CampaignRule[]): Promise<PlacementConfig> {
    const config = await super.setCampaigns(placement, campaigns);
    this.hooks.onSave(config);
    return config;
  }

  /** In storage only: every version of every flow would fill the object's memory. */
  protected override keepVersion(flow: Flow): void {
    this.hooks.onVersion(flow);
  }

  protected override async readVersion(placement: string, variantId: string, version: number): Promise<Flow | undefined> {
    return this.hooks.readVersion(versionKey(placement, variantId, version));
  }

  protected override onEvents(events: AnalyticsEvent[]): void {
    this.hooks.onEvents(events);
  }

  override async saveTest(test: FlowTest): Promise<void> {
    await super.saveTest(test);
    this.hooks.onTests(await this.listTests());
  }

  override async saveCampaignName(campaign: CampaignName): Promise<void> {
    await super.saveCampaignName(campaign);
    this.hooks.onCampaignNames(await this.listCampaignNames());
  }

  override async deleteCampaignName(placement: string): Promise<void> {
    await super.deleteCampaignName(placement);
    this.hooks.onCampaignNames(await this.listCampaignNames());
  }

  override async saveLink(link: FlowLink): Promise<void> {
    await super.saveLink(link);
    this.hooks.onLinks(await this.listLinks());
  }

  protected override onCounts(changed: ChangedCounts): void {
    this.hooks.onCounts(changed);
  }
}

/** The API for one workspace. Each workspace gets its own instance and storage. */
export class KopeesHub extends DurableObject<Env> {
  private app: ReturnType<typeof createApiApp> | null = null;
  private repo: PersistentFlowRepository | null = null;
  private router: WorkspaceRouter | null = null;
  private keys: KvCachedKeyStore | undefined;
  private workspaceId: string | null = null;
  private peopleToDelete: PeopleToDelete | null = null;
  /** The workspace was erased. Only this marker is left, so a late event can't start it again. */
  private erased = false;

  constructor(ctx: DurableObjectState, env: Env) {
    super(ctx, env);
    ctx.blockConcurrencyWhile(async () => {
      const sql = this.ctx.storage.sql;
      sql.exec('CREATE TABLE IF NOT EXISTS kv (key TEXT PRIMARY KEY, value TEXT NOT NULL)');
      this.erased = sql.exec("SELECT 1 FROM kv WHERE key = 'erased_at'").toArray().length > 0;
      if (this.erased) return;
      const stored = sql.exec<{ value: string }>("SELECT value FROM kv WHERE key = 'workspace_id'").toArray()[0];
      // Objects created before workspaces existed hold `default`'s data.
      const hasData = sql.exec("SELECT 1 FROM kv WHERE key = 'placements'").toArray().length > 0;
      const workspaceId = stored ? (JSON.parse(stored.value) as string) : hasData ? DEFAULT_WORKSPACE_ID : null;
      if (workspaceId) this.init(workspaceId);
    });
  }

  /** Binds this object to its workspace on first use; it can never serve another one. */
  private ensureWorkspace(workspaceId: string): boolean {
    if (this.erased) return false;
    if (this.workspaceId) return this.workspaceId === workspaceId;
    this.init(workspaceId);
    return true;
  }

  private init(workspaceId: string): void {
    this.workspaceId = workspaceId;
    const sql = this.ctx.storage.sql;
    sql.exec(
      'CREATE TABLE IF NOT EXISTS events (id INTEGER PRIMARY KEY AUTOINCREMENT, body TEXT NOT NULL)',
    );
    sql.exec('CREATE TABLE IF NOT EXISTS kv (key TEXT PRIMARY KEY, value TEXT NOT NULL)');
    // Who reached each step. Never pruned, so a stopped flow keeps its results.
    sql.exec('CREATE TABLE IF NOT EXISTS funnel_counts (key TEXT PRIMARY KEY, body TEXT NOT NULL)');

    sql.exec('CREATE TABLE IF NOT EXISTS campaign_counts (key TEXT PRIMARY KEY, body TEXT NOT NULL)');
    sql.exec('CREATE TABLE IF NOT EXISTS funnel_daily (key TEXT PRIMARY KEY, body TEXT NOT NULL)');

    // Flows as they were published, by `versionKey`.
    sql.exec('CREATE TABLE IF NOT EXISTS flow_versions (key TEXT PRIMARY KEY, body TEXT NOT NULL)');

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
    writeJson('workspace_id', workspaceId);

    const isDefault = workspaceId === DEFAULT_WORKSPACE_ID;
    const stores = storesFor(this.env, workspaceId);
    const queued = Boolean(stores.events && stores.archive);
    const placements = readJson<PlacementConfig[]>('placements');
    const people = new SqlitePeopleLedger(sql);
    const peopleToDelete = (this.peopleToDelete = new PeopleToDelete(sql));
    // Read once, to fill the list of people when an object first starts with one.
    const events = !people.isEmpty() ? [] : sql
      .exec<{ body: string }>('SELECT body FROM events ORDER BY id DESC LIMIT ?', MAX_STORED_EVENTS)
      .toArray()
      .reverse()
      .map((r) => JSON.parse(r.body) as AnalyticsEvent);

    const storedCounts = sql
      .exec<{ body: string }>('SELECT body FROM funnel_counts')
      .toArray()
      .map((r) => JSON.parse(r.body) as FunnelCount);
    const funnelCounts = storedCounts.length > 0 ? storedCounts : undefined;
    const storedDaily = sql
      .exec<{ body: string }>('SELECT body FROM funnel_daily')
      .toArray()
      .map((r) => JSON.parse(r.body) as DailyCount);
    const campaignCounts = sql
      .exec<{ body: string }>('SELECT body FROM campaign_counts')
      .toArray()
      .map((r) => JSON.parse(r.body) as CampaignCount);
    const dailyCounts = storedDaily.length > 0 ? storedDaily : undefined;
    const saveDaily = (daily: DailyCount[]) => {
      for (const c of daily) {
        sql.exec(
          'INSERT INTO funnel_daily (key, body) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET body = excluded.body',
          dailyKey(c),
          JSON.stringify(c),
        );
      }
    };
    const saveCounts = (counts: FunnelCount[]) => {
      for (const c of counts) {
        sql.exec(
          'INSERT INTO funnel_counts (key, body) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET body = excluded.body',
          JSON.stringify([c.placement, c.variantId, c.event, c.screenId, c.platform]),
          JSON.stringify(c),
        );
      }
    };

    // `default` is seeded with the demo flow; new workspaces start empty.
    const saved = {
      tests: readJson<FlowTest[]>('tests'),
      changes: readJson<PlacementChange[]>('changes'),
      campaignNames: readJson<CampaignName[]>('campaign_names'),
      links: readJson<FlowLink[]>('flow_links'),
    };
    const initialState: FlowRepositoryState | undefined = placements
      ? { placements, events, funnelCounts, dailyCounts, campaignCounts, ...saved }
      : isDefault
        ? undefined
        : { placements: [], events: [] };

    const repo = new PersistentFlowRepository(initialState, {
      onSave: (config) => {
        // Every change is noted with the placement it changed, so they're saved together.
        const { placements: live, changes } = repo.exportState();
        writeJson('placements', live);
        writeJson('changes', changes);
        // Refresh the edge cache; KV is eventually consistent (typically < 60s globally).
        this.ctx.waitUntil(
          stores.flows.put(kvKeyFor(workspaceId, config.placement), JSON.stringify(config)).catch((err) =>
            console.error('KV mirror failed', err),
          ),
        );
      },
      onDeleteRawEvents: async () => {
        sql.exec('DELETE FROM events');
        if (stores.archive) await deleteArchivedEvents(archiveFolders(stores.archive), workspaceId);
      },
      onDeletePerson: (userId) => {
        const rows = sql.exec("DELETE FROM events WHERE json_extract(body, '$.userId') = ? RETURNING 1", userId).toArray();
        if (!stores.archive) return { found: rows.length > 0, pendingUntil: null };
        peopleToDelete.add(userId);
        this.ctx.waitUntil(this.ctx.storage.setAlarm(Date.now()));
        return { found: rows.length > 0, pendingUntil: new Date(Date.now() + DELETED_WITHIN_MS).toISOString() };
      },
      save: (write) => {
        try {
          this.ctx.storage.transactionSync(write);
        } catch (err) {
          // Storage was rolled back but the counts in memory weren't: start again from storage.
          this.ctx.abort('Saving analytics failed');
          throw err;
        }
      },
      onEvents: (batch) => {
        people.pruneNext(new Date().toISOString().slice(0, 10));
        if (queued) return; // The queue consumer archives them.
        for (const event of batch) {
          sql.exec('INSERT INTO events (body) VALUES (?)', JSON.stringify(event));
        }
        sql.exec(
          'DELETE FROM events WHERE id <= (SELECT MAX(id) FROM events) - ?',
          MAX_STORED_EVENTS,
        );
      },
      onCounts: ({ counts, daily, campaigns }) => {
        saveCounts(counts);
        saveDaily(daily);
        for (const c of campaigns) {
          sql.exec(
            'INSERT INTO campaign_counts (key, body) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET body = excluded.body',
            campaignKey(c),
            JSON.stringify(c),
          );
        }
      },
      onTests: (tests) => writeJson('tests', tests),
      onCampaignNames: (names) => writeJson('campaign_names', names),
      onLinks: (links) => writeJson('flow_links', links),
      onVersion: (flow) => {
        const { placement, variantId, version } = flow;
        sql.exec('INSERT OR REPLACE INTO flow_versions (key, body) VALUES (?, ?)', versionKey(placement, variantId, version), JSON.stringify(flow));
        sql.exec('DELETE FROM flow_versions WHERE key = ?', versionKey(placement, variantId, version - KEPT_VERSIONS));
      },
      readVersion: (key) => {
        const row = sql.exec<{ body: string }>('SELECT body FROM flow_versions WHERE key = ?', key).toArray()[0];
        return row && (JSON.parse(row.body) as Flow);
      },
    }, people);
    this.repo = repo;
    this.ctx.waitUntil(this.scheduleWork());
    // First start with counts: keep what the stored events add up to.
    if (!funnelCounts) saveCounts(repo.exportState().funnelCounts ?? []);
    if (!dailyCounts) saveDaily(repo.exportState().dailyCounts ?? []);
    if (!placements) {
      // First boot: persist the initial placements so KV and storage agree.
      writeJson('placements', repo.exportState().placements);
    }

    // The first draft keeps the key it had when a workspace held a single one.
    const draftKey = (id: string) => (id === MAIN_DRAFT_ID ? 'workspace' : `draft:${id}`);
    // Off without the STRIPE_SECRET_KEY secret.
    const billing = this.env.DB ? billingFromEnv(this.env, new SqlBillingStore(asSqlDatabase(this.env.DB))) : undefined;
    // Everything people and agents do goes through this one. Counting events doesn't.
    const planned: FlowRepository = billing?.limited(workspaceId, repo) ?? repo;
    const main = new LiveWorkspaceService(planned, undefined, readJson<LiveWorkspaceState>(draftKey(MAIN_DRAFT_ID)));
    const flows = new FlowLibrary(planned, main, {
      readIndex: () => readJson<FlowLibraryIndex>('drafts'),
      writeIndex: (index) => writeJson('drafts', index),
      readDraft: (id) => readJson<LiveWorkspaceState>(draftKey(id)),
      writeDraft: (id, state) => writeJson(draftKey(id), { ...state, past: state.past.slice(-PERSISTED_HISTORY) }),
    });

    this.router = new WorkspaceRouter({ workspaceId, defaultRepo: planned, defaultFlows: flows });
    this.keys = this.env.DB ? new KvCachedKeyStore(new SqlKeyStore(asSqlDatabase(this.env.DB)), this.env.FLOWS) : undefined;
    this.app = createApiApp({
      router: this.router,
      primaryWorkspaceId: workspaceId,
      // The object re-checks every key itself: a key for another workspace gets 404 here.
      // Through the KV cache, so revoking a key here also clears it at the edge.
      keys: this.keys,
      auth: authOptionsFor(this.env),
      billing,
      allowedOrigins: this.env.STUDIO_URL ? [this.env.STUDIO_URL] : [],
      studioApiKey: this.env.STUDIO_API_KEY,
      files: filesFor(this.env, workspaceId),
      // Names and notes are a team's content, so with a region they stay in this object. Without D1 too.
      brand: new SqlBrandStore(this.env.DB && !regionOf(workspaceId) ? asSqlDatabase(this.env.DB) : objectDatabase(sql)),
      // Off without the ANTHROPIC_API_KEY secret. Daily turn counts live in D1 when it's bound.
      agent: agentFromEnv(
        this.env,
        this.env.DB
          ? {
              usage: new SqlAgentUsageStore(asSqlDatabase(this.env.DB)),
              // Notes and chats can quote a team's content, so with a region they stay in this object.
              ...agentContent(regionOf(workspaceId) ? objectDatabase(sql) : asSqlDatabase(this.env.DB)),
            }
          : { usage: new InMemoryAgentUsageStore(), memory: new InMemoryAgentMemoryStore(), chats: new InMemoryAgentChatStore() },
      ),
      agentPaused: this.env.DB ? () => isAiPaused(asSqlDatabase(this.env.DB!)) : undefined,
      requireAuth: true,
    });
  }

  override async fetch(request: Request): Promise<Response> {
    const workspaceId = request.headers.get(WORKSPACE_HEADER) ?? DEFAULT_WORKSPACE_ID;
    if (!this.ensureWorkspace(workspaceId)) {
      return Response.json({ error: 'Workspace not found' }, { status: 404 });
    }
    const response = await this.app!.fetch(request);
    if (this.keys) this.ctx.waitUntil(this.keys.drain());
    return response;
  }

  private hasStoredEvents(): boolean {
    return this.ctx.storage.sql.exec('SELECT 1 FROM events LIMIT 1').toArray().length > 0;
  }

  /** Sets the alarm for the next background work, if there is any. */
  private async scheduleWork(): Promise<void> {
    const stores = storesFor(this.env, this.workspaceId!);
    if (!stores.archive) return;
    const now = Date.now();
    const next = stores.events && this.hasStoredEvents() ? now : this.peopleToDelete!.nextAt(now);
    if (next !== null) await this.ctx.storage.setAlarm(Math.max(next, now + 1_000));
  }

  /** Background work, a part at a time. Cloudflare runs a failed alarm again by itself. */
  override async alarm(): Promise<void> {
    if (this.erased || !this.workspaceId) return;
    const stores = storesFor(this.env, this.workspaceId);
    if (!stores.archive) return;
    if (stores.events) await this.moveStoredEvents(this.workspaceId);
    try {
      await this.peopleToDelete!.step(rewritableFiles(stores.archive), this.workspaceId);
    } catch (err) {
      // Cloudflare gives up on an alarm after a few failures, so this one goes on by itself.
      console.error("Deleting people's archived events failed, trying again later", err);
      if (!this.erased) await this.ctx.storage.setAlarm(Date.now() + RETRY_WORK_MS);
      return;
    }
    if (!this.erased) await this.scheduleWork();
  }

  /**
   * Moves raw events stored before there was an archive to R2, a part at a time. They are
   * deleted here only after R2 has them.
   */
  private async moveStoredEvents(workspaceId: string): Promise<void> {
    const { sql } = this.ctx.storage;
    const rows = sql.exec<{ id: number; body: string }>('SELECT id, body FROM events ORDER BY id LIMIT ?', MOVE_EVENTS_AT_ONCE).toArray();
    if (rows.length === 0) return;
    const { archive } = pipelineSteps(this.env);
    await Promise.all([...olderEventFiles(workspaceId, rows)].map(([key, body]) => archive(key, body)));
    sql.exec('DELETE FROM events WHERE id <= ?', rows.at(-1)!.id);
  }

  /** RPC from the edge fast path: records an SDK heartbeat and notifies connected Studios. */
  async recordSdkHeartbeat(workspaceId: string, heartbeat: SdkHeartbeat): Promise<void> {
    if (!this.ensureWorkspace(workspaceId)) return;
    const services = await this.router!.get(workspaceId);
    await services.health.record(heartbeat);
  }

  /**
   * RPC from the hourly job: deletes everything the workspace has outside the account
   * database. Safe to repeat, so a run that failed halfway is finished by the next one.
   */
  async erase(workspaceId: string): Promise<void> {
    if (workspaceId === DEFAULT_WORKSPACE_ID) throw new Error("The server's own workspace can't be erased");
    if (this.workspaceId && this.workspaceId !== workspaceId) throw new Error('This object belongs to another workspace');
    const { storage } = this.ctx;
    const mark = () => {
      storage.sql.exec('CREATE TABLE IF NOT EXISTS kv (key TEXT PRIMARY KEY, value TEXT NOT NULL)');
      storage.sql.exec("INSERT OR IGNORE INTO kv (key, value) VALUES ('erased_at', ?)", JSON.stringify(new Date().toISOString()));
    };
    // Marked first, so nothing new is written while the rest goes.
    this.erased = true;
    mark();
    this.app = this.repo = this.router = null;

    const { flows, archive } = storesFor(this.env, workspaceId);
    let cursor: string | undefined;
    do {
      const page = await flows.list({ prefix: kvKeyFor(workspaceId, ''), cursor });
      await Promise.all(page.keys.map((k) => flows.delete(k.name)));
      cursor = page.list_complete ? undefined : page.cursor;
    } while (cursor);
    if (archive) await deleteArchivedEvents(archiveFolders(archive), workspaceId);
    await storage.deleteAlarm();
    await storage.deleteAll();
    mark();
  }

  /** RPC from the admin: how many people opened this workspace's flows in each month. Starts nothing in an unused object. */
  async countPeople(months: string[]): Promise<number[]> {
    const { repo } = this;
    return repo ? Promise.all(months.map((month) => repo.countPeople(month))) : months.map(() => 0);
  }

  /** RPC from the queue consumer: counts a batch. See `PipelineSteps.count` for what it returns. */
  async countEvents({ workspaceId, events, platform, appVersion, receivedAt }: QueuedBatch): Promise<CountedEvent[] | null> {
    if (this.erased) return null;
    if (!this.ensureWorkspace(workspaceId)) throw new Error('This object belongs to another workspace');
    const deleted = events.map((e) => this.peopleToDelete!.covers(e.userId, receivedAt));
    const recorded = await this.repo!.recordEvents(events.filter((_, i) => !deleted[i]), platform, receivedAt, appVersion);
    let next = 0;
    return deleted.map((gone) => !gone && (recorded[next++]?.campaignId ?? null));
  }
}

// ── Edge routing ─────────────────────────────────────────────────────────────

/**
 * Verified keys: cached per isolate (30 s), and behind that in KV (replicated to every
 * Cloudflare location), so app traffic doesn't wait on the D1 primary. KV misses and the
 * periodic re-check read from the nearest D1 replica, as do session lookups.
 */
let edgeCallers: {
  resolver: CallerResolver;
  keys: KvCachedKeyStore | undefined;
  db: D1Database | undefined;
  legacy: string;
} | null = null;
let edgeSessions: { resolver: SessionResolver; db: D1Database } | null = null;

function sessionsFor(env: Env): SessionResolver | undefined {
  if (!env.DB) return undefined;
  if (!edgeSessions || edgeSessions.db !== env.DB) {
    const primary = new SqlAuthStore(asSqlDatabase(env.DB));
    edgeSessions = { resolver: new SessionResolver(new SqlAuthStore(replicaReadsOf(env.DB)), primary), db: env.DB };
  }
  return edgeSessions.resolver;
}

function callersFor(env: Env): CallerResolver {
  const legacy = env.STUDIO_API_KEY ?? '';
  if (!edgeCallers || edgeCallers.db !== env.DB || edgeCallers.legacy !== legacy) {
    const keys = env.DB
      ? new KvCachedKeyStore(new SqlKeyStore(asSqlDatabase(env.DB), replicaReadsOf(env.DB)), env.FLOWS)
      : undefined;
    edgeCallers = {
      resolver: new CallerResolver(keys, legacy),
      keys,
      db: env.DB,
      legacy,
    };
  }
  return edgeCallers.resolver;
}

function requestKey(c: Context): string {
  const header = c.req.header('X-API-Key');
  if (header) return header;
  const auth = c.req.header('Authorization');
  if (auth?.toLowerCase().startsWith('bearer ')) return auth.slice(7).trim();
  return c.req.query('key') ?? '';
}

/**
 * The workspace a request belongs to, or a 401 for an unknown or revoked Kopees key.
 * Only `kp_…` keys need a lookup; everything else belongs to `default`.
 */
async function workspaceOf(c: Context<EdgeEnv>): Promise<{ id: string; keyPrefix: string | null } | Response> {
  const key = requestKey(c);
  if (!key && !isAuthRoute(c.req.path)) {
    // A signed-in Studio session picks its workspace (the object re-checks it).
    const token = readSessionCookie(c);
    const sessions = token ? sessionsFor(c.env) : undefined;
    if (sessions) {
      const session = await sessions.resolve(token, requestedWorkspace(c));
      if (session.status === 'forbidden') return c.json({ error: "You're not a member of that workspace" }, 403);
      if (session.status === 'ok') return { id: session.workspaceId, keyPrefix: null };
    }
  }
  if (!kindOfKey(key)) return { id: DEFAULT_WORKSPACE_ID, keyPrefix: null };
  const caller = await callersFor(c.env).resolve(key);
  if (!caller.ok) return c.json({ error: 'Invalid or revoked Kopees API key' }, 401);
  return { id: caller.workspaceId, keyPrefix: caller.keyPrefix };
}

function hubFor(env: Env, workspaceId: string): DurableObjectStub<KopeesHub> {
  const region = regionOf(workspaceId);
  // The same name is a different object in each jurisdiction, so this must never vary.
  const hubs = region === 'eu' || region === 'us' ? env.HUB.jurisdiction(region) : env.HUB;
  // Cloudflare only looks at the hint when the object is first created.
  return hubs.get(hubs.idFromName(hubName(workspaceId)), region === 'apac' ? { locationHint: 'apac' } : undefined);
}

const forwardedHeartbeats = new Map<string, { at: number; signature: string }>();

/** True when this isolate should forward the heartbeat (new, changed, or 30s since the last). */
function shouldForward(workspaceId: string, h: SdkHeartbeat, now: number): boolean {
  const key = `${workspaceId}|${h.kind}|${installKeyOf(h)}`;
  const signature = `${h.status}|${h.flowVersion}|${h.variantId}|${h.keyPrefix}`;
  const last = forwardedHeartbeats.get(key);
  if (last && last.signature === signature && now - last.at < EDGE_HEARTBEAT_INTERVAL_MS) return false;
  if (forwardedHeartbeats.size >= 2_000) forwardedHeartbeats.clear();
  forwardedHeartbeats.set(key, { at: now, signature });
  return true;
}

type EdgeWorkspace = { id: string; keyPrefix: string | null };
type EdgeEnv = { Bindings: Env; Variables: { timing: ServerTiming; workspace?: EdgeWorkspace } };

/** The caller's workspace, resolved once per request (a KV miss falls through to the object). */
async function resolveWorkspace(c: Context<EdgeEnv>): Promise<EdgeWorkspace | Response> {
  const known = c.get('workspace');
  if (known) return known;
  const workspace = await c.get('timing').measure('auth', () => workspaceOf(c));
  if (!(workspace instanceof Response)) c.set('workspace', workspace);
  return workspace;
}

const edge = new Hono<EdgeEnv>();

// Server-Timing on every response: where the request spent its time (see scripts/latency.mjs).
edge.use('*', async (c, next) => {
  const timing = new ServerTiming();
  c.set('timing', timing);
  const start = performance.now();
  await next();
  const colo = (c.req.raw as { cf?: { colo?: string } }).cf?.colo;
  timing.add('edge', performance.now() - start, colo);
  c.res = timing.apply(c.res);
  // Key-cache fills and last-used updates finish after the response is sent.
  const keys = edgeCallers?.keys;
  if (keys) c.executionCtx.waitUntil(keys.drain());
});

// Answered here, without waking a Durable Object. `?deep=1` checks the workspace's object too.
edge.get('/health', async (c, next) => {
  // A misconfigured deploy falls through, so the catch-all reports it.
  if (c.req.query('deep') || !c.env.STUDIO_API_KEY) return next();
  return c.json({
    ok: true,
    schemaVersion: CURRENT_SCHEMA_VERSION,
    mcp: { enabled: true, endpoint: '/mcp', toolCount: MCP_TOOL_CATALOG.length },
    colo: (c.req.raw as { cf?: { colo?: string } }).cf?.colo ?? null,
    timestamp: new Date().toISOString(),
  });
});

edge.use(
  '/v1/flows/*',
  cors({ origin: '*', exposeHeaders: ['ETag', 'X-Flow-Version', 'X-Flow-Variant', 'Server-Timing'] }),
);

// Hot SDK path: serve published flows straight from KV at the edge.
edge.get('/v1/flows/:placement', async (c, next) => {
  const timing = c.get('timing');
  const workspace = await resolveWorkspace(c);
  if (workspace instanceof Response) return workspace;

  const cached = await timing.measure('kv', () =>
    storesFor(c.env, workspace.id).flows.get<PlacementConfig>(kvKeyFor(workspace.id, c.req.param('placement')), {
      type: 'json',
      cacheTtl: 30,
    }),
  );
  if (!cached) return next(); // Not mirrored yet: fall through to the Durable Object.
  const response = respondWithFlow(c, cached);

  const heartbeat = flowFetchHeartbeat(c, response, workspace.keyPrefix);
  if (heartbeat && shouldForward(workspace.id, heartbeat, Date.now())) {
    c.executionCtx.waitUntil(
      hubFor(c.env, workspace.id)
        .recordSdkHeartbeat(workspace.id, heartbeat)
        .catch((err: unknown) => console.error('SDK heartbeat failed', err)),
    );
  }
  return response;
});

/** How long a Cloudflare location may keep a file: that long after it's deleted, it can still open there. */
const FILE_EDGE_SECONDS = 86_400;

// Uploaded pictures, from the cache of the nearest location or straight from the bucket.
edge.get('/v1/files/:workspace/:file', async (c) => {
  const { origin, pathname } = new URL(c.req.url);
  const key = new Request(origin + pathname);
  const cached = c.req.method === 'GET' ? await caches.default.match(key) : undefined;
  if (cached) {
    const response = new Response(cached.body, cached);
    response.headers.set('Cache-Control', 'public, max-age=31536000, immutable');
    return partOf(response, c.req.header('Range'));
  }
  const response = await respondWithFile(c, filesFor(c.env, c.req.param('workspace')));
  if (response.status === 200 && c.req.method === 'GET') {
    const copy = response.clone();
    const kept = new Response(copy.body, copy);
    kept.headers.set('Cache-Control', `public, max-age=${FILE_EDGE_SECONDS}`);
    c.executionCtx.waitUntil(caches.default.put(key, kept));
  }
  return partOf(response, c.req.header('Range'));
});

const icons = new IconPictures(async () => iconRenderer);

// Icons from the icon libraries. Each location draws one once and then has it in its cache.
edge.get('/v1/icons/*', async (c) => {
  const { origin, pathname } = new URL(c.req.url);
  const key = new Request(origin + pathname);
  const cached = await caches.default.match(key);
  if (cached) return cached;
  const retryAfter = edgeLimiter.hit(defaultClientIp(c), RATE_RULES.icons);
  if (retryAfter > 0) return c.json({ error: `Too many requests (icons). Try again in ${retryAfter}s.` }, 429, { 'Retry-After': String(retryAfter), 'Access-Control-Allow-Origin': '*' });
  const response = await respondWithIcon(c.req.raw, icons);
  if (response.status === 200) c.executionCtx.waitUntil(caches.default.put(key, response.clone()));
  return response;
});

/** What the queue consumer does with a batch. */
function pipelineSteps(env: Env): PipelineSteps {
  return {
    count: (batch) => hubFor(env, batch.workspaceId).countEvents(batch),
    archive: async (key, body) => {
      const bucket = storesFor(env, workspaceOfKey(key)).archive;
      if (!bucket) throw new Error('The ARCHIVE bucket binding is missing');
      await bucket.put(key, body, { httpMetadata: { contentType: 'application/x-ndjson' } });
    },
  };
}

function archiveFolders(bucket: R2Bucket): ArchiveFolders {
  return {
    async folders(prefix) {
      const found: string[] = [];
      let cursor: string | undefined;
      do {
        const page = await bucket.list({ prefix, delimiter: '/', cursor });
        found.push(...page.delimitedPrefixes);
        cursor = page.truncated ? page.cursor : undefined;
      } while (cursor);
      return found;
    },
    async removeAll(prefix) {
      // Listing starts over each time, since the files just listed are gone.
      for (;;) {
        const { objects, truncated } = await bucket.list({ prefix });
        if (objects.length > 0) await bucket.delete(objects.map((o) => o.key));
        if (!truncated) return;
      }
    },
  };
}

function rewritableFiles(bucket: R2Bucket): RewritableFiles {
  return {
    async list(prefix, after, limit) {
      const { objects, truncated } = await bucket.list({ prefix, limit, ...(after && { startAfter: after }) });
      return { keys: objects.map((o) => o.key), more: truncated };
    },
    async read(key) {
      const object = await bucket.get(key);
      return object && { body: await object.text(), etag: object.etag };
    },
    async replace(key, body, etag) {
      await bucket.put(key, body, { httpMetadata: { contentType: 'application/x-ndjson' }, onlyIf: { etagMatches: etag } });
    },
    remove: (key) => bucket.delete(key),
  };
}

/** Counted per isolate, so it's looser than the object's own limit, but it needs no round trip. */
const edgeLimiter = new MemoryRateLimiter();

// Only logged, so it doesn't need a workspace.
registerStudioSpeed(edge, edgeLimiter, defaultClientIp);

edge.use('/v1/events', async (c, next) => {
  if (c.req.method !== 'POST' || !c.env.EVENTS || !c.env.ARCHIVE || !c.env.STUDIO_API_KEY) return next();
  return cors({ origin: '*', exposeHeaders: ['Server-Timing', 'Retry-After'] })(c, next);
});

// Analytics: put the batch on the queue and answer. Falls through when there's no queue.
edge.post(
  '/v1/events',
  async (c, next) => (c.env.EVENTS && c.env.ARCHIVE && c.env.STUDIO_API_KEY ? next() : forwardToHub(c)),
  rateLimit(edgeLimiter, RATE_RULES.events, defaultClientIp),
  bodyLimit({ maxSize: MAX_EVENTS_BODY_BYTES, onError: (c) => c.json({ error: 'Analytics batch is too large' }, 413) }),
  async (c) => {
    const workspace = await resolveWorkspace(c);
    if (workspace instanceof Response) return workspace;
    const queue = storesFor(c.env, workspace.id).events!;
    const request = await readEvents(c);
    if (request instanceof Response) return request;

    const batches = toQueuedBatches({ workspaceId: workspace.id, receivedAt: Date.now(), ...request });
    try {
      await c.get('timing').measure('queue', () => Promise.all(batches.map((batch) => queue.send(batch))));
    } catch (err) {
      // The queue is down or a batch doesn't fit: do the consumer's work here instead.
      console.error('Queueing events failed, counting them directly', err);
      const steps = pipelineSteps(c.env);
      let failed = false;
      await consumeBatches(
        batches.map((body) => ({ body, attempts: 1, ack: () => {}, retry: () => { failed = true; } })),
        steps,
      );
      if (failed) return c.json({ error: 'Analytics are unavailable. Try again later.' }, 503);
    }

    for (const heartbeat of eventHeartbeats(c, request.events, workspace.keyPrefix)) {
      if (!shouldForward(workspace.id, heartbeat, Date.now())) continue;
      c.executionCtx.waitUntil(
        hubFor(c.env, workspace.id)
          .recordSdkHeartbeat(workspace.id, heartbeat)
          .catch((err: unknown) => console.error('SDK heartbeat failed', err)),
      );
    }
    return c.json({ accepted: request.events.length }, 202);
  },
);

let edgeAdmin: { app: ReturnType<typeof createAdminApp>; env: Env } | null = null;

/** The admin of the whole server, or null when ADMIN_EMAIL, D1 or sign-in is missing. */
function adminFor(env: Env): ReturnType<typeof createAdminApp> | null {
  const email = adminEmailFrom(env.ADMIN_EMAIL);
  const auth = authOptionsFor(env);
  if (!email || !env.DB || !auth) return null;
  if (edgeAdmin?.env === env) return edgeAdmin.app;
  const db = asSqlDatabase(env.DB);
  const buckets = [env.ARCHIVE, env.ARCHIVE_EU, env.ARCHIVE_US].filter((b) => b !== undefined);
  const app = createAdminApp({
    email,
    db,
    auth: new SqlAuthStore(db),
    // Through the KV cache, so revoking a key also clears it at the edge.
    keys: new KvCachedKeyStore(new SqlKeyStore(db), env.FLOWS),
    billing: billingFromEnv(env, new SqlBillingStore(db)),
    studioUrl: env.STUDIO_URL,
    people: (id, months) => hubFor(env, id).countPeople(months),
    failedBatches: buckets.length
      ? async () => (await Promise.all(buckets.map((b) => b.list({ prefix: 'failed-events/' })))).reduce((n, page) => n + page.objects.length, 0)
      : undefined,
    setup: {
      signIn: [...(['github', 'google'] as const).filter((p) => auth.providers[p]), ...(auth.mailer ? ['email'] : [])],
      email: Boolean(auth.mailer),
      aiModel: env.ANTHROPIC_API_KEY ? (env.AGENT_MODEL?.trim() || DEFAULT_AGENT_MODEL) : null,
      regions: auth.regions ?? [],
    },
    limiter: edgeLimiter,
  });
  edgeAdmin = { app, env };
  return app;
}

// Answered here: it's about all workspaces, so it belongs to none of their objects.
edge.all('/v1/admin/*', (c) => adminFor(c.env)?.fetch(c.req.raw) ?? c.json({ error: 'Not found' }, 404));

// Everything else (and KV misses) goes to the workspace's Durable Object.
edge.all('*', forwardToHub);

async function forwardToHub(c: Context<EdgeEnv>): Promise<Response> {
  if (!c.env.STUDIO_API_KEY) {
    return c.json({ error: 'Server misconfigured: STUDIO_API_KEY secret is not set' }, 500);
  }
  const timing = c.get('timing');
  const workspace = await resolveWorkspace(c);
  if (workspace instanceof Response) return workspace;

  // Overwrite whatever the client sent: only the edge decides the workspace.
  const forwarded = new Request(c.req.raw);
  forwarded.headers.set(WORKSPACE_HEADER, workspace.id);
  return timing.measure('do', () => hubFor(c.env, workspace.id).fetch(forwarded));
}

/** The queue that gets batches after their last retry must have a name ending in this. */
const FAILED_QUEUE_SUFFIX = '-failed';

async function tidyArchive(env: Env, bucket: R2Bucket): Promise<void> {
  const { count, archive } = pipelineSteps(env);
  const result = await recountFailedBatches(
    {
      list: async (prefix, limit) => (await bucket.list({ prefix, limit })).objects.map((o) => o.key),
      read: async (key) => (await (await bucket.get(key))?.text()) ?? null,
      write: archive,
      remove: (key) => bucket.delete(key),
    },
    count,
  );
  if (result.counted + result.failed > 0) console.log('Counted failed event batches again', result);
  const days = retentionDays(env.EVENT_RETENTION_DAYS);
  if (days) {
    const expired = await expireArchive(archiveFolders(bucket), days);
    if (expired > 0) console.log('Deleted old raw events', { days: expired });
  }
}

export default {
  fetch: edge.fetch,
  async queue(delivery, env) {
    // Without a bucket nothing can be archived; throwing makes the queue keep the messages.
    if (!env.ARCHIVE) throw new Error('The ARCHIVE bucket binding is missing');
    const steps = pipelineSteps(env);
    if (delivery.queue.endsWith(FAILED_QUEUE_SUFFIX)) await keepFailedBatches(delivery.messages, steps.archive);
    else await consumeBatches(delivery.messages, steps);
  },
  // Every hour (see [triggers] in the Wrangler config): count batches that failed again, and
  // delete raw events that are past their time, then erase workspaces deleted a week ago.
  async scheduled(_event, env) {
    const buckets = [env.ARCHIVE, env.ARCHIVE_EU, env.ARCHIVE_US].filter((b) => b !== undefined);
    // Each region on its own: trouble in one doesn't stop the others.
    const results = await Promise.allSettled(buckets.map((bucket) => tidyArchive(env, bucket)));
    // After the archive, so a batch that was just counted again is erased too.
    if (env.DB) {
      const db = asSqlDatabase(env.DB);
      const keys = new KvCachedKeyStore(new SqlKeyStore(db), env.FLOWS);
      results.push(
        ...(await Promise.allSettled([
          new SqlAuthStore(db).deleteOldSignInCodes(),
          eraseDueWorkspaces(new SqlAuthStore(db), async (id) => {
            await keys.forgetWorkspace(id);
            await filesFor(env, id)?.removeAll(id);
            await hubFor(env, id).erase(id);
          }).then(({ erased, failed }) => {
            if (erased > 0) console.log('Erased deleted workspaces', { erased });
            if (failed > 0) throw new Error(`${failed} deleted workspaces couldn't be erased`);
          }),
        ])),
      );
    }
    const failed = results.filter((r) => r.status === 'rejected');
    for (const { reason } of failed) console.error('The hourly job failed', reason);
    if (failed.length > 0) throw new Error('Part of the hourly job failed');
  },
} satisfies ExportedHandler<Env, QueuedBatch>;
