import { Hono, type Context } from 'hono';
import { bodyLimit } from 'hono/body-limit';
import { cors } from 'hono/cors';
import { secureHeaders } from 'hono/secure-headers';
import { z } from 'zod';
import { WebStandardStreamableHTTPServerTransport } from '@modelcontextprotocol/sdk/server/webStandardStreamableHttp.js';
import {
  AnalyticsBatchSchema,
  SPLIT_PLATFORMS,
  type PlacementConfig,
  CURRENT_SCHEMA_VERSION,
  FlowSchema,
  chooseVariant,
  validateFlowGraph,
  type AnalyticsEvent,
} from '@kopees/core';
import {
  MCP_SERVER_VERSION,
  MCP_TOOL_CATALOG,
  createKopeesMcpServer,
  executeMcpTool,
  type AgentActivityEntry,
  type StudioViewState,
} from '@kopees/mcp';
import {
  SessionResolver,
  WORKSPACE_SELECT_HEADER,
  isAuthRoute,
  readSessionCookie,
  registerAuthRoutes,
  type AuthOptions,
} from './auth.js';
import { CampaignError, publishEverywhere } from './campaigns.js';
import {
  ATTACHMENT_LIMITS,
  AGENT_INPUT_LIMITS,
  CHAT_LIMITS,
  RenameChatBody,
  SaveChatBody,
  isChatId,
  parseAttachments,
  runAgentTurn,
  monthStart,
  utcDay,
  workspaceMemoryTool,
  type AgentEvent,
  type AgentHistoryMessage,
  type AgentServices,
} from './agent/index.js';
import { PLANS, PlanLimitError, canUpgrade, isInterval, isPaidPlan, isSubscribed, liveUse, peopleUse, planById, upgradeHint, type Billing } from './billing/index.js';
import { BRAND_LIMITS, BrandAssetBody, bytesOf, pictureSize, roleOf, type BrandStore } from './brand.js';
import { fontInfo } from './fontFile.js';
import { FILE_LIMITS, FileError, fileKind, filePath, isFileName, partOf, respondWithFile, saveFile, type FileStore } from './files.js';
import { respondWithIcon, type IconPictures } from './icons.js';
import { FlowLibraryError } from './flowLibrary.js';
import { type ApiKeyKind, type KeyStore } from './keys.js';
import { registerStudioSpeed } from './studioSpeed.js';
import { MemoryRateLimiter, RATE_RULES, defaultClientIp, networkOf, rateLimit, type RateLimiter } from './rateLimit.js';
import { FlowTestError, MAX_RUNNING } from './flowTests.js';
import { dayOf, toFunnelPlatform, type FunnelPlatform } from './funnel.js';
import { appVersionOf, identifySdkClient, platformOf, SDK_HEADERS, type SdkHeartbeat } from './sdkHealth.js';
import { MAX_LIST_ENTRIES, MAX_OBJECT_FIELDS, hasTooManyEntries, hasTooManyFields } from './jsonLimits.js';
import { InMemoryFlowRepository, TrafficError, type FlowRepository } from './store.js';
import { CallerResolver, UnknownWorkspaceError, WorkspaceRouter, type Caller, type WorkspaceServices } from './tenancy.js';
import type { LiveWorkspaceService, WorkspaceEvent } from './workspace.js';

export interface ApiOptions {
  /** Repository of the `default` workspace. Ignored when `router` is given. */
  repo?: FlowRepository;
  /** Live draft of the `default` workspace. Ignored when `router` is given. */
  workspace?: LiveWorkspaceService;
  /** Opens other workspaces' repositories (multi-workspace). Ignored when `router` is given. */
  openWorkspaceRepo?: (workspaceId: string) => Promise<FlowRepository>;
  /** Prebuilt workspace router (the Cloudflare Durable Object passes its own). */
  router?: WorkspaceRouter;
  /** The workspace `/health` reports on. Defaults to `default`. */
  primaryWorkspaceId?: string;
  /** Workspaces and API keys. Without it only STUDIO_API_KEY works and /v1/keys returns 501. */
  keys?: KeyStore;
  /** The `default` workspace's secret key (STUDIO_API_KEY). */
  studioApiKey?: string;
  /** Sign-in with GitHub/Google and browser sessions. Off when absent. */
  auth?: AuthOptions;
  /** Browser origins allowed to call with cookies (Studio). Defaults to `auth.studioUrl`. */
  allowedOrigins?: string[];
  /** Request rate limits (see rateLimit.ts). Defaults to in-memory counters. */
  rateLimiter?: RateLimiter;
  /** The client's IP for per-IP limits. Defaults to CF-Connecting-IP (Cloudflare). */
  clientIp?: (c: Context) => string;
  /**
   * The Studio AI agent (/v1/agent/*). Off when absent: status says so and chat answers 503.
   * Build it with `agentFromEnv` (needs ANTHROPIC_API_KEY).
   */
  agent?: AgentServices;
  /** Paid plans and their limits. Off when absent, and then nothing is limited by a plan. */
  billing?: Billing;
  /** The admin of the whole server (/v1/admin/*), from `createAdminApp`. Off when absent. */
  admin?: { fetch(request: Request): Response | Promise<Response> };
  /** Whether an admin paused the AI agent on the whole server. */
  agentPaused?: () => Promise<boolean>;
  /** Uploaded pictures and animations (/v1/files). Off when absent. */
  files?: FileStore;
  /** Draws the pictures of icons from the icon libraries (/v1/icons). Off when absent. */
  icons?: IconPictures;
  /** The workspace's logo, pictures, videos, fonts and so on (/v1/brand). Off when absent, or without `files`. */
  brand?: BrandStore;
  /**
   * When true, every non-public route (/mcp, /v1/workspace/*, /v1/mcp/*, /v1/studio/*)
   * requires the studio API key. Public routes: /health, GET /v1/flows/:placement, POST /v1/events,
   * POST /v1/studio-speed.
   * Always enabled in production (Cloudflare Worker). Defaults to REQUIRE_AUTH=1 env in Node.
   */
  requireAuth?: boolean;
}

export const MCP_SERVER_NAME = 'kopees';

function readEnv(name: string): string | undefined {
  const proc = (globalThis as { process?: { env?: Record<string, string | undefined> } }).process;
  return proc?.env?.[name];
}

/** Extracts a caller's key from X-API-Key, `Authorization: Bearer <key>`, or `?key=` (EventSource cannot send headers). */
function extractApiKey(c: Context): string {
  const header = c.req.header('X-API-Key');
  if (header) return header;
  const auth = c.req.header('Authorization');
  if (auth?.toLowerCase().startsWith('bearer ')) return auth.slice(7).trim();
  return c.req.query('key') ?? '';
}

type ResolvedCaller = Extract<Caller, { ok: true }>;
type AppEnv = { Variables: { caller: ResolvedCaller; ws: WorkspaceServices; draft?: LiveWorkspaceService } };

/** Write requests larger than this are rejected (flows are typically 10–200 kB). */
const MAX_BODY_BYTES = 2 * 1024 * 1024;
/** An analytics batch is at most 100 small events. */
export const MAX_EVENTS_BODY_BYTES = 256 * 1024;
/** As in AnalyticsBatchSchema, but checked before validating. */
const MAX_EVENTS_PER_BATCH = 100;

/** Stripe signs its requests instead of sending a key. */
const BILLING_WEBHOOK = '/v1/billing/webhook';

function isPublicRoute(method: string, path: string): boolean {
  if (method === 'OPTIONS') return true;
  if (path === '/health') return true;
  if (method === 'GET' && path.startsWith('/v1/flows/')) return true;
  if (method === 'POST' && path === '/v1/events') return true;
  if (method === 'POST' && path === BILLING_WEBHOOK) return true;
  if (isAuthRoute(path)) return true;
  return false;
}

/**
 * Edge-cached SDK config delivery: deterministic A/B bucketing + ETag / 304.
 * Shared by the API app and the Cloudflare Worker's KV fast path.
 */
export function respondWithFlow(c: Context, config: PlacementConfig | undefined): Response {
  const placement = c.req.param('placement') ?? config?.placement ?? '';
  const userId = c.req.query('userId') ?? 'anonymous';
  const maxSchemaVersion = Number(c.req.query('schemaVersion') ?? CURRENT_SCHEMA_VERSION);

  if (!config || config.variants.length === 0) {
    return c.json({ error: 'Placement not found' }, 404);
  }

  const ifNoneMatch = c.req.header('If-None-Match');
  const etagStart = (variantId: string) => `W/"${placement}-${variantId}-v`;
  const etagEnd = (campaign: string | null) => (campaign ? `-${campaign}"` : '"');
  // The SDK sends the ETag of its cached flow, which says what the person got before.
  const has = (variantId: string, campaign: string | null) => {
    const [start, end] = [etagStart(variantId), etagEnd(campaign)];
    return Boolean(ifNoneMatch?.startsWith(start) && ifNoneMatch.endsWith(end) && /^\d+$/.test(ifNoneMatch.slice(start.length, -end.length)));
  };
  const { variant, campaignId } = chooseVariant({ ...config, placement }, userId, platformOf((name) => c.req.header(name)), has);
  const { flow } = variant;

  if (Number.isFinite(maxSchemaVersion) && flow.schemaVersion > maxSchemaVersion) {
    return c.json(
      {
        error: 'SDK schema version too old for this flow; use bundled fallback',
        requiredSchemaVersion: flow.schemaVersion,
      },
      426,
    );
  }

  // The campaign is part of the answer: the same flow from another campaign is a new response.
  const etag = `${etagStart(flow.variantId)}${flow.version}${etagEnd(campaignId)}`;

  c.header('ETag', etag);
  // The split can depend on the platform, so shared caches must not mix them up.
  c.header('Vary', `${SDK_HEADERS.platform}, User-Agent`, { append: true });
  c.header('X-Flow-Version', String(flow.version));
  c.header('X-Flow-Variant', flow.variantId);
  c.header('Cache-Control', 'public, max-age=30, stale-while-revalidate=300');

  if (ifNoneMatch && ifNoneMatch === etag) {
    return c.body(null, 304);
  }

  return c.json({ flow, campaignId });
}

/**
 * The heartbeat a flow response leaves for Studio's live SDK check, or null when the
 * request didn't come from the SDK. Shared with the Worker's KV fast path.
 */
export function flowFetchHeartbeat(c: Context, response: Response, keyPrefix: string | null): SdkHeartbeat | null {
  const client = identifySdkClient({ header: (n) => c.req.header(n), query: (n) => c.req.query(n) }, 'flow_fetch');
  if (!client) return null;
  const version = response.headers.get('X-Flow-Version');
  return {
    ...client,
    placement: c.req.param('placement') ?? '',
    keyPrefix,
    kind: 'flow_fetch',
    status: response.status,
    flowVersion: version ? Number(version) : null,
    variantId: response.headers.get('X-Flow-Variant'),
  };
}

/** The events in a `POST /v1/events` request, or the error to answer with. */
export async function readEvents(c: Context): Promise<{ events: AnalyticsEvent[]; platform: FunnelPlatform; appVersion?: string } | Response> {
  let body: unknown;
  try {
    body = await c.req.json();
  } catch {
    return c.json({ error: 'Invalid JSON body' }, 400);
  }
  const { events } = (body ?? {}) as { events?: unknown };
  if ((Array.isArray(events) && events.length > MAX_EVENTS_PER_BATCH) || hasTooManyEntries(body)) {
    return c.json({ error: `Send at most ${MAX_EVENTS_PER_BATCH} events at once` }, 400);
  }
  const parsed = AnalyticsBatchSchema.safeParse(body);
  if (!parsed.success) {
    return c.json({ error: 'Validation failed', issues: parsed.error.flatten() }, 400);
  }
  const header = (name: string) => c.req.header(name);
  const appVersion = appVersionOf(header);
  return { events: parsed.data.events, platform: toFunnelPlatform(platformOf(header)), ...(appVersion ? { appVersion } : {}) };
}

/** SDK heartbeats a batch of events stands for: one per placement. */
export function eventHeartbeats(c: Context, events: AnalyticsEvent[], keyPrefix: string | null): SdkHeartbeat[] {
  const client = identifySdkClient({ header: (n) => c.req.header(n) }, 'events');
  if (!client) return [];
  const placements = [...new Set(events.map((e) => e.placement))].slice(0, 5);
  return placements.map((placement) => ({
    ...client,
    placement,
    keyPrefix,
    kind: 'events',
    status: null,
    flowVersion: null,
    variantId: null,
  }));
}

/** Runs bookkeeping after the response without delaying it or failing the request. */
function runInBackground(c: Context, task: Promise<unknown>): void {
  const safe = task.catch((err) => console.error('[kopees] background task failed:', err));
  try {
    c.executionCtx.waitUntil(safe);
  } catch {
    // Node has no execution context; the promise still runs to completion.
  }
}

/** Who to name in the audit log for a request. */
/**
 * Deleting events can't be undone, so it takes an owner, or the server's own key where there
 * is no sign-in. An API key made in Studio may be in the hands of an AI agent.
 */
function mayDeleteEvents(caller: ResolvedCaller): boolean {
  return caller.kind === 'session' ? caller.role === 'owner' : caller.keyPrefix === null;
}

function actorOf(caller: ResolvedCaller): string {
  if (caller.kind === 'session') return `user:${caller.userId}`;
  return caller.keyPrefix ?? (caller.kind === 'secret' ? 'workspace-key' : 'local-dev');
}

type Publisher = { type: 'person'; userId: string } | { type: 'mcp' } | { type: 'key' };

/** What Studio shows of `actorOf`. Null when it names nobody, like the server's own key. */
function publisherOf(by: string): Publisher | null {
  if (by.startsWith('user:')) return { type: 'person', userId: by.slice('user:'.length) };
  if (by === 'mcp') return { type: 'mcp' };
  return by.startsWith('kp_') ? { type: 'key' } : null;
}

/**
 * The workspace a signed-in Studio asks for: the X-Kopees-Workspace header, or `?workspace=`
 * on GET requests (EventSource can't send headers).
 */
export function requestedWorkspace(c: Context): string | undefined {
  return c.req.header(WORKSPACE_SELECT_HEADER) || (c.req.method === 'GET' ? c.req.query('workspace') : undefined) || undefined;
}

/** Secret keys and signed-in users may edit, publish and manage keys. */
function canWrite(caller: ResolvedCaller): boolean {
  return caller.kind === 'secret' || caller.kind === 'session';
}

const SAFE_METHODS = new Set(['GET', 'HEAD', 'OPTIONS']);

const KEY_KINDS: readonly ApiKeyKind[] = ['secret', 'publishable'];

const DraftName = z.string().trim().min(1).max(100);
const DraftActor = z.string().max(80).optional();
const FolderName = z.string().trim().min(1).max(60);
const CreateDraftBody = z.object({
  name: DraftName.optional(),
  placement: z.string().trim().min(1).max(64).optional(),
  copyOf: z.string().max(400).optional(),
  flow: FlowSchema.optional(),
  folder: FolderName.optional(),
  open: z.boolean().optional(),
  actor: DraftActor,
});
const Shares = z.record(z.string().max(64), z.number());
const TrafficBody = z.object({ shares: Shares, ios: Shares.optional(), android: Shares.optional() }).strict();
/** Two years: a year, and the one before to compare it with. */
const MAX_DAILY_DAYS = 732;
const Day = z.string().regex(/^\d{4}-\d{2}-\d{2}$/).refine((d) => !Number.isNaN(Date.parse(d)));
/** Pages of the flow list. Without a limit it's the whole list, as before. */
const DraftsQuery = z.object({
  limit: z.coerce.number().int().min(1).max(200).optional(),
  offset: z.coerce.number().int().min(0).default(0),
  /** `0` leaves out the flows themselves, for callers that only need names and where a flow is used. */
  flows: z.enum(['0', '1']).default('1'),
});
const DailyQuery = z.object({ from: Day, to: Day }).refine(({ from, to }) => {
  const days = (Date.parse(to) - Date.parse(from)) / 86_400_000;
  return days >= 0 && days <= MAX_DAILY_DAYS;
});
const StartTestBody = z
  .object({
    name: z.string().trim().min(1).max(100),
    placement: z.string().min(1).max(64),
    platform: z.enum(['all', ...SPLIT_PLATFORMS]).default('all'),
    goal: z
      .discriminatedUnion('type', [
        z.object({ type: z.literal('completed') }),
        z.object({ type: z.literal('screen'), screenId: z.string().min(1).max(64) }),
      ])
      .default({ type: 'completed' }),
    controlId: z.string().min(1).max(64),
    shares: Shares,
  })
  .strict();
const DeletePersonBody = z.object({ userId: z.string().min(1).max(128) }).strict();
const OrderBody = z.object({ ids: z.array(z.string().max(64)).max(MAX_RUNNING) }).strict();
const SharesBody = z.object({ shares: Shares }).strict();
const RenameTestBody = z.object({ name: z.string().trim().min(1).max(100) }).strict();
/** Apps hold this name in code, so it's kept to what's safe in a URL. */
const NewPlacement = z.string().trim().regex(/^[A-Za-z0-9][A-Za-z0-9_.-]{0,63}$/);
const CampaignBody = z.object({ name: z.string().trim().min(1).max(100), placement: NewPlacement }).strict();
const AddFlowBody = z.object({ draftId: z.string().min(1).max(400) }).strict();
const EndTestBody = z.object({ winner: z.string().min(1).max(64).optional() }).strict();
const UpdateDraftBody = z
  .object({ name: DraftName.optional(), archived: z.boolean().optional(), folder: FolderName.nullable().optional(), actor: DraftActor })
  .refine((b) => b.name !== undefined || b.archived !== undefined || b.folder !== undefined);

function libraryError(c: Context, err: unknown): Response {
  if (err instanceof FlowLibraryError) return c.json({ error: err.message }, err.status);
  throw err;
}

export function createApiApp(options: ApiOptions = {}) {
  const router =
    options.router ??
    new WorkspaceRouter({
      defaultRepo: options.repo ?? new InMemoryFlowRepository(),
      defaultLive: options.workspace,
      openRepo: options.openWorkspaceRepo,
    });
  const keys = options.keys;
  const studioApiKey = options.studioApiKey ?? readEnv('STUDIO_API_KEY') ?? 'dev_studio_key';
  const requireAuth = options.requireAuth ?? readEnv('REQUIRE_AUTH') === '1';
  const callers = new CallerResolver(keys, studioApiKey);
  const primaryWorkspaceId = options.primaryWorkspaceId ?? 'default';
  const sessions = options.auth ? new SessionResolver(options.auth.store) : undefined;
  const allowedOrigins = new Set(
    (options.allowedOrigins ?? (options.auth?.studioUrl ? [options.auth.studioUrl] : [])).map((o) => o.replace(/\/+$/, '')),
  );

  const app = new Hono<AppEnv>();
  const limiter = options.rateLimiter ?? new MemoryRateLimiter();
  const clientIp = options.clientIp ?? defaultClientIp;
  /** This API's address as phones know it, for the addresses that go into flows. */
  const publicUrl = (c: Context) => (options.auth?.baseUrl ?? new URL(c.req.url).origin).replace(/\/+$/, '');

  // Phones load these without a key, and Studio from another address. So this comes before the
  // caller is looked up, and before the headers that keep other answers to their own address.
  app.get('/v1/files/:workspace/:file', async (c) => partOf(await respondWithFile(c, options.files), c.req.header('Range')));
  app.get('/v1/icons/*', rateLimit(limiter, RATE_RULES.icons, clientIp), (c) => respondWithIcon(c.req.raw, options.icons));

  // It has its own check of who is asking, which no key passes.
  app.all('/v1/admin/*', (c) => options.admin?.fetch(c.req.raw) ?? c.json({ error: 'Not found' }, 404));

  app.use('*', secureHeaders());
  app.use(
    '*',
    cors({
      // Studio's origin may send cookies (signed-in sessions); everyone else gets `*` without them.
      origin: (origin) => (allowedOrigins.has(origin) ? origin : '*'),
      credentials: true,
      allowMethods: ['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'OPTIONS'],
      allowHeaders: [
        'Content-Type',
        'Authorization',
        'If-None-Match',
        'X-API-Key',
        'Accept',
        'Mcp-Session-Id',
        'MCP-Protocol-Version',
        SDK_HEADERS.sdk,
        SDK_HEADERS.platform,
        SDK_HEADERS.appVersion,
        WORKSPACE_SELECT_HEADER,
      ],
      exposeHeaders: ['ETag', 'X-Flow-Version', 'X-Flow-Variant', 'Mcp-Session-Id', 'MCP-Protocol-Version', 'Server-Timing'],
    }),
  );

  app.use(
    '/v1/events',
    bodyLimit({
      maxSize: MAX_EVENTS_BODY_BYTES,
      onError: (c) => c.json({ error: 'Analytics batch is too large' }, 413),
    }),
  );
  // Agent messages may carry attachments (images, PDFs), so they get a larger limit of their own.
  app.use(
    '/v1/agent/chat',
    bodyLimit({
      maxSize: ATTACHMENT_LIMITS.requestBytes,
      onError: (c) => c.json({ error: 'Attachments are too large: keep the total under 20 MB' }, 413),
    }),
  );
  const generalBodyLimit = bodyLimit({
    maxSize: MAX_BODY_BYTES,
    onError: (c) => c.json({ error: `Request body is larger than ${MAX_BODY_BYTES / 1024 / 1024} MB` }, 413),
  });
  app.use('*', (c, next) => (c.req.path === '/v1/agent/chat' || c.req.path === '/v1/files' ? next() : generalBodyLimit(c, next)));
  app.use(
    '/v1/files',
    bodyLimit({
      maxSize: FILE_LIMITS.pictureBytes,
      onError: (c) => c.json({ error: `Files can be up to ${FILE_LIMITS.pictureBytes / 1024 / 1024} MB` }, 413),
    }),
  );

  app.onError((err, c) => {
    if (err instanceof PlanLimitError) return c.json({ error: err.message, code: 'plan_limit', planLimit: err.limit }, 403);
    console.error(err);
    return c.text('Internal Server Error', 500);
  });

  registerStudioSpeed(app, limiter, clientIp);

  /**
   * Resolves the caller's key to a workspace. Public routes accept no key (the `default`
   * workspace), a publishable key or a secret key. Every other route needs a secret key,
   * except in local development (REQUIRE_AUTH unset), where keyless requests use `default`.
   */
  app.use('*', async (c, next) => {
    const isPublic = isPublicRoute(c.req.method, c.req.path);
    if (c.req.method === 'OPTIONS' || c.req.path === '/health') return next();

    const key = extractApiKey(c);
    let caller = await callers.resolve(key);
    if (!caller.ok) {
      return c.json({ error: 'Invalid or revoked Kopees API key' }, 401);
    }

    // No key: a signed-in browser session, if there is one.
    if (!key && sessions && !isAuthRoute(c.req.path)) {
      const session = await sessions.resolve(readSessionCookie(c), requestedWorkspace(c));
      if (session.status === 'forbidden') {
        return c.json({ error: "You're not a member of that workspace" }, 403);
      }
      if (session.status === 'ok') {
        // Cookies ride along on cross-site requests, so writes must come from Studio itself.
        const origin = c.req.header('Origin');
        if (!SAFE_METHODS.has(c.req.method) && (!origin || (!allowedOrigins.has(origin) && origin !== new URL(c.req.url).origin))) {
          return c.json({ error: 'Cross-site request blocked' }, 403);
        }
        caller = { ok: true, workspaceId: session.workspaceId, kind: 'session', keyPrefix: null, userId: session.userId, role: session.role };
      }
    }
    if (!isPublic && caller.kind === 'publishable') {
      return c.json(
        { error: 'Publishable keys can only read flows and send events. Use a secret key (kp_sec_…) here.' },
        403,
      );
    }
    if (!isPublic && caller.kind === 'none' && requireAuth) {
      return c.json({ error: 'Unauthorized: send your Kopees workspace key as X-API-Key or Authorization: Bearer' }, 401);
    }

    c.set('caller', caller);
    try {
      c.set('ws', await router.get(caller.workspaceId));
    } catch (err) {
      // A valid key for a workspace this instance doesn't serve. On Cloudflare each Durable
      // Object serves one workspace, so this also stops cross-workspace access there.
      if (err instanceof UnknownWorkspaceError) return c.json({ error: 'Workspace not found' }, 404);
      throw err;
    }
    return next();
  });

  // Callers are known by now. A list entry takes at least 2 bytes, so small bodies always pass.
  app.use('*', async (c, next) => {
    const size = Number(c.req.header('Content-Length') ?? Infinity);
    if (SAFE_METHODS.has(c.req.method) || c.req.path === '/v1/events' || c.req.path === '/v1/files' || size < MAX_LIST_ENTRIES * 2) return next();
    // A copy, so routes (and the MCP transport) can still read the body.
    const body: unknown = await c.req.raw.clone().json().catch(() => null);
    if (hasTooManyEntries(body)) return c.json({ error: `The lists in a request can hold ${MAX_LIST_ENTRIES} entries in total` }, 413);
    if (hasTooManyFields(body)) return c.json({ error: `An object in a request can have ${MAX_OBJECT_FIELDS} fields` }, 413);
    return next();
  });

  // Rate limits. Per IP where there's no identity yet (sign-in, SDK analytics), per caller elsewhere.
  const callerKey = (c: Context<AppEnv>) => {
    const caller = c.get('caller');
    return `${caller.workspaceId}:${caller.keyPrefix ?? caller.userId ?? caller.kind}:${caller.kind === 'none' ? clientIp(c) : ''}`;
  };
  const onlyMethods = (methods: string[], handler: ReturnType<typeof rateLimit>): ReturnType<typeof rateLimit> =>
    async (c, next) => (methods.includes(c.req.method) ? handler(c, next) : next());

  app.use('/v1/auth/:provider/start', rateLimit(limiter, RATE_RULES.auth, clientIp));
  app.use('/v1/auth/:provider/callback', rateLimit(limiter, RATE_RULES.auth, clientIp));
  for (const rule of [RATE_RULES.codes, RATE_RULES.codesHourly]) {
    app.use('/v1/auth/email/start', onlyMethods(['POST'], rateLimit(limiter, rule, (c) => networkOf(clientIp(c)))));
  }
  app.use('/v1/auth/email/verify', rateLimit(limiter, RATE_RULES.auth, clientIp));
  app.use('/v1/auth/workspaces/*', rateLimit(limiter, RATE_RULES.auth, clientIp));
  app.use('/v1/auth/account', rateLimit(limiter, RATE_RULES.auth, clientIp));
  app.use('/v1/auth/invites/*', rateLimit(limiter, RATE_RULES.auth, clientIp));
  app.use('/v1/auth/workspaces/:id/invites', onlyMethods(['POST'], rateLimit(limiter, RATE_RULES.invites, clientIp)));
  app.use('/v1/events', onlyMethods(['POST'], rateLimit(limiter, RATE_RULES.events, clientIp)));
  app.use('/v1/keys', onlyMethods(['POST'], rateLimit(limiter, RATE_RULES.keys, callerKey)));
  app.use('/v1/keys/*', onlyMethods(['DELETE'], rateLimit(limiter, RATE_RULES.keys, callerKey)));
  app.use('/v1/files', onlyMethods(['POST'], rateLimit(limiter, RATE_RULES.files, callerKey)));
  app.use('/v1/agent/chat', onlyMethods(['POST'], rateLimit(limiter, RATE_RULES.agent, callerKey)));
  for (const path of ['checkout', 'portal', 'refresh']) app.use(`/v1/billing/${path}`, rateLimit(limiter, RATE_RULES.billing, callerKey));
  app.use('/v1/studio/placements/:placement/traffic', onlyMethods(['PUT'], rateLimit(limiter, RATE_RULES.publish, callerKey)));
  app.use('/v1/studio/placements/:placement/publish', onlyMethods(['POST'], rateLimit(limiter, RATE_RULES.publish, callerKey)));
  for (const path of ['/v1/workspace', '/v1/workspace/*', '/mcp', '/v1/mcp/execute', '/v1/studio/drafts', '/v1/studio/drafts/*', '/v1/studio/folders/*', '/v1/studio/raw-events', '/v1/studio/people', '/v1/brand/*']) {
    app.use(path, onlyMethods(['POST', 'PUT', 'PATCH', 'DELETE'], rateLimit(limiter, RATE_RULES.writes, callerKey)));
  }

  if (options.auth && sessions) {
    const onWorkspacesClosed = async (ids: string[]) => {
      for (const id of ids) {
        for (const { prefix } of (await keys?.listKeys(id)) ?? []) callers.forget(prefix);
        await keys?.forgetWorkspace?.(id);
      }
    };
    registerAuthRoutes(app, { onWorkspacesClosed, billing: options.billing, ...options.auth }, sessions);
  }

  /** The draft a request works on: `?draft=<id>`, or the workspace's current flow. */
  const draftOf = (c: Context<AppEnv>): LiveWorkspaceService => c.get('draft') ?? c.get('ws').live;
  for (const path of ['/v1/workspace', '/v1/workspace/*', '/mcp', '/v1/mcp/execute', '/v1/agent/chat']) {
    app.use(path, async (c, next) => {
      const id = c.req.query('draft');
      if (id) {
        try {
          c.set('draft', await c.get('ws').flows.draft(id));
        } catch (err) {
          return libraryError(c, err);
        }
      }
      return next();
    });
  }

  // Healthcheck
  app.get('/health', async (c) => {
    const workspace = (await router.get(primaryWorkspaceId)).flows;
    return c.json({
      ok: true,
      schemaVersion: CURRENT_SCHEMA_VERSION,
      mcp: {
        enabled: true,
        endpoint: '/mcp',
        toolCount: MCP_TOOL_CATALOG.length,
        connectedStudios: workspace.getSubscriberCount(),
      },
      timestamp: new Date().toISOString(),
    });
  });

  // -------------------------------------------------------------------------
  // Official Model Context Protocol (MCP) Streamable HTTP Endpoint (/mcp)
  // Connects directly with Claude Code, Codex, Antigravity, Cursor, Windsurf & VS Code
  // -------------------------------------------------------------------------
  app.get('/mcp', (c) => {
    const workspace = c.get('ws').flows;
    const accept = c.req.header('Accept') ?? '';
    if (!accept.includes('text/event-stream')) {
      return c.json({
        name: MCP_SERVER_NAME,
        version: MCP_SERVER_VERSION,
        protocol: 'MCP Streamable HTTP (JSON-RPC 2.0)',
        endpoint: '/mcp',
        toolCount: MCP_TOOL_CATALOG.length,
        connectedStudios: workspace.getSubscriberCount(),
        docs: 'Send MCP JSON-RPC 2.0 POST requests to /mcp with Accept: application/json, text/event-stream',
      });
    }
    return c.json({ error: 'Stateless MCP HTTP server: send JSON-RPC requests via POST /mcp' }, 405);
  });

  app.post('/mcp', async (c) => {
    const actorHeader =
      c.req.header('X-MCP-Client') ??
      c.req.header('User-Agent')?.split('/')[0] ??
      'mcp-http-agent';

    const transport = new WebStandardStreamableHTTPServerTransport({
      sessionIdGenerator: undefined,
      enableJsonResponse: true,
    });
    const mcpServer = createKopeesMcpServer({
      adapter: draftOf(c),
      library: c.get('ws').flows,
      actorName: actorHeader,
      apiUrl: publicUrl(c),
    });

    await mcpServer.connect(transport);
    try {
      const response = await transport.handleRequest(c.req.raw);
      return response;
    } finally {
      await mcpServer.close();
    }
  });

  app.delete('/mcp', (c) => c.body(null, 204));

  // -------------------------------------------------------------------------
  // MCP Tool Catalog & Direct Playground Execution Routes
  // -------------------------------------------------------------------------
  app.get('/v1/mcp/tools', async (c) => {
    const workspace = c.get('ws').flows;
    const snapshot = await workspace.current.getSnapshot();
    return c.json({
      server: {
        name: MCP_SERVER_NAME,
        version: MCP_SERVER_VERSION,
        transport: ['streamable-http', 'stdio'],
        httpEndpoint: '/mcp',
        connectedStudios: workspace.getSubscriberCount(),
      },
      revision: snapshot.revision,
      tools: MCP_TOOL_CATALOG,
    });
  });

  app.post('/v1/mcp/execute', async (c) => {
    let body: { tool?: string; args?: unknown; actor?: string };
    try {
      body = (await c.req.json()) as { tool?: string; args?: unknown; actor?: string };
    } catch {
      return c.json({ error: 'Invalid JSON body' }, 400);
    }

    if (!body.tool || typeof body.tool !== 'string') {
      return c.json({ error: 'Missing required "tool" name' }, 400);
    }

    const result = await executeMcpTool(body.tool, body.args ?? {}, draftOf(c), {
      library: c.get('ws').flows,
      actor: body.actor ?? 'mcp-playground',
      apiUrl: publicUrl(c),
    });
    return c.json(result, result.ok ? 200 : 400);
  });

  // -------------------------------------------------------------------------
  // Studio AI agent (/v1/agent/*): Claude edits the live draft through the MCP tools
  // -------------------------------------------------------------------------
  const agent = options.agent;
  const billing = options.billing;
  /** A plan's allowance is for a month. Without plans the server's own limit is for a day. */
  const agentAllowance = async (workspaceId: string, daily: number, day: string) => {
    const plan = await billing?.limitsOf(workspaceId);
    return plan?.aiReplies == null
      ? { period: 'day' as const, limit: daily, from: day, plan: null }
      : { period: 'month' as const, limit: plan.aiReplies, from: monthStart(day), plan };
  };
  /** Workspaces with a turn in progress: one at a time, so two turns never interleave edits. */
  const agentBusy = new Set<string>();

  app.get('/v1/agent/status', async (c) => {
    if (!agent) return c.json({ enabled: false, reason: 'ANTHROPIC_API_KEY is not set on this server' });
    const { period, limit, from, plan } = await agentAllowance(c.get('ws').id, agent.dailyLimit, utcDay());
    const used = await agent.usage.turnsUsed(c.get('ws').id, from);
    return c.json({
      enabled: true,
      model: agent.model.id,
      period,
      limit,
      used,
      remaining: Math.max(0, limit - used),
      /** A bigger plan has more replies. */
      canUpgrade: plan !== null && canUpgrade('aiReplies', plan),
      busy: agentBusy.has(c.get('ws').id),
    });
  });

  // What the agent remembers about this workspace (Claude's memory tool), so people can check and clear it.
  app.get('/v1/agent/memory', async (c) => {
    if (!agent?.memory) return c.json({ enabled: false, files: [] });
    return c.json({ enabled: true, files: await agent.memory.list(c.get('ws').id) });
  });

  app.delete('/v1/agent/memory', async (c) => {
    if (!agent?.memory) return c.json({ error: 'The agent has no memory on this server', code: 'agent_disabled' }, 503);
    const path = c.req.query('path');
    if (path) await agent.memory.delete(c.get('ws').id, path);
    else await agent.memory.clear(c.get('ws').id);
    return c.body(null, 204);
  });

  // Saved conversations with the agent, by flow. Everyone in the workspace shares them.
  const NO_CHATS = { error: 'This server does not save conversations with the agent', code: 'agent_disabled' };
  app.get('/v1/agent/chats', async (c) => {
    if (!agent?.chats) return c.json({ enabled: false, chats: [] });
    const draft = c.req.query('draft');
    if (!draft) return c.json({ error: 'Missing "draft": the flow whose chats to list' }, 400);
    return c.json({ enabled: true, chats: await agent.chats.list(c.get('ws').id, draft) });
  });

  app.get('/v1/agent/chats/:id', async (c) => {
    const chat = await agent?.chats?.get(c.get('ws').id, c.req.param('id'));
    return chat ? c.json(chat) : c.json({ error: 'No such chat', code: 'not_found' }, 404);
  });

  app.put('/v1/agent/chats/:id', async (c) => {
    if (!agent?.chats) return c.json(NO_CHATS, 503);
    const id = c.req.param('id');
    const body = SaveChatBody.safeParse(await c.req.json().catch(() => null));
    if (!isChatId(id) || !body.success) return c.json({ error: 'Not a valid chat', code: 'bad_chat' }, 400);
    const { draft, title, turns } = body.data;
    if (JSON.stringify(turns).length > CHAT_LIMITS.jsonChars) return c.json({ error: 'This chat is too long to save', code: 'chat_too_long' }, 413);
    return c.json(await agent.chats.save(c.get('ws').id, { id, draftId: draft, title, turns }));
  });

  app.patch('/v1/agent/chats/:id', async (c) => {
    if (!agent?.chats) return c.json(NO_CHATS, 503);
    const body = RenameChatBody.safeParse(await c.req.json().catch(() => null));
    if (!body.success) return c.json({ error: `A title has 1 to ${CHAT_LIMITS.titleChars} characters` }, 400);
    const found = await agent.chats.rename(c.get('ws').id, c.req.param('id'), body.data.title);
    return found ? c.body(null, 204) : c.json({ error: 'No such chat', code: 'not_found' }, 404);
  });

  app.delete('/v1/agent/chats/:id', async (c) => {
    if (!agent?.chats) return c.json(NO_CHATS, 503);
    await agent.chats.delete(c.get('ws').id, c.req.param('id'));
    return c.body(null, 204);
  });

  app.post('/v1/agent/chat', async (c) => {
    if (!agent) {
      return c.json({ error: 'The AI agent is off on this server (ANTHROPIC_API_KEY is not set)', code: 'agent_disabled' }, 503);
    }
    let body: { message?: unknown; history?: unknown; attachments?: unknown };
    try {
      body = (await c.req.json()) as typeof body;
    } catch {
      return c.json({ error: 'Invalid JSON body' }, 400);
    }
    const message = typeof body.message === 'string' ? body.message.trim() : '';
    if (!message) return c.json({ error: 'Missing "message"' }, 400);
    if (message.length > AGENT_INPUT_LIMITS.messageChars) {
      return c.json({ error: `"message" is longer than ${AGENT_INPUT_LIMITS.messageChars} characters` }, 400);
    }
    const history = Array.isArray(body.history) ? (body.history as AgentHistoryMessage[]) : [];
    const attachments = parseAttachments(body.attachments);
    if (!attachments.ok) return c.json({ error: attachments.error, code: 'bad_attachment' }, 400);

    const ws = c.get('ws');
    if (agentBusy.has(ws.id)) {
      return c.json({ error: 'The agent is already working on this workspace. Wait for it to finish.', code: 'agent_busy' }, 409);
    }
    if (await options.agentPaused?.()) {
      return c.json({ error: 'The AI agent is paused for now. Your flows and chats are safe, and you can keep editing by hand.', code: 'agent_paused' }, 503);
    }
    const day = utcDay();
    const { period, limit, from, plan } = await agentAllowance(ws.id, agent.dailyLimit, day);
    if (!(await agent.usage.takeTurn(ws.id, day, limit, from))) {
      const error = plan
        ? `This workspace has used its plan's ${limit} agent replies for this month. New ones come on the 1st, at 00:00 UTC.${upgradeHint('aiReplies', plan)}`
        : `This workspace has used its ${limit} agent replies for today. The limit resets at 00:00 UTC.`;
      return c.json({ error, code: 'agent_quota', period, limit, ...(plan ? { planLimit: 'aiReplies' } : {}) }, 429);
    }
    agentBusy.add(ws.id);
    const draft = draftOf(c);
    const release = ws.flows.hold();

    const encoder = new TextEncoder();
    const disconnect = new AbortController();
    const stream = new ReadableStream<Uint8Array>({
      async start(controller) {
        const send = (event: AgentEvent) => {
          controller.enqueue(encoder.encode(`event: ${event.type}\ndata: ${JSON.stringify(event)}\n\n`));
        };
        try {
          const done = await runAgentTurn({
            model: agent.model,
            workspace: draft,
            apiUrl: publicUrl(c),
            message,
            history,
            attachments: attachments.attachments,
            memory: agent.memory ? workspaceMemoryTool(agent.memory, ws.id) : undefined,
            brand:
              options.brand && options.files
                ? { brand: options.brand, files: options.files, workspaceId: ws.id, apiUrl: publicUrl(c) }
                : undefined,
            emit: send,
            signal: disconnect.signal,
            limits: agent.limits,
          });
          const tokens = { inputTokens: done.usage.inputTokens + done.usage.cacheReadTokens + done.usage.cacheWriteTokens, outputTokens: done.usage.outputTokens };
          if (tokens.inputTokens === 0 && tokens.outputTokens === 0) {
            // The model was never reached (or answered nothing billable): give the turn back.
            await agent.usage.returnTurn(ws.id, day);
          } else {
            await agent.usage.addTokens(ws.id, day, tokens);
          }
        } catch (err) {
          console.error('Agent turn failed', err);
        } finally {
          agentBusy.delete(ws.id);
          release();
          try {
            controller.close();
          } catch {
            // Already closed by the client
          }
        }
      },
      cancel() {
        disconnect.abort();
      },
    });

    return new Response(stream, {
      headers: {
        'Content-Type': 'text/event-stream',
        'Cache-Control': 'no-cache, no-transform',
        Connection: 'keep-alive',
        'X-Accel-Buffering': 'no',
      },
    });
  });

  // -------------------------------------------------------------------------
  // Plans and payments (/v1/billing): only on a server with Stripe keys
  // -------------------------------------------------------------------------
  const billingStatus = async (c: Context<AppEnv>, on: Billing) => {
    const { id, repo } = c.get('ws');
    const caller = c.get('caller');
    const [plan, record, grant, aiReplies, live] = await Promise.all([
      on.planOf(id),
      on.store.get(id),
      on.store.grantOf(id),
      agent ? agent.usage.turnsUsed(id, monthStart(utcDay())) : 0,
      liveUse(repo),
    ]);
    const { people, publishingPaused } = await peopleUse(repo, plan && planById(plan).limits.people);
    return {
      enabled: true,
      testMode: on.testMode,
      seller: on.seller,
      soldByStripe: on.soldByStripe,
      plans: PLANS,
      /** Null for the server's own workspace: it has no plan and no limits. */
      plan,
      subscription:
        record && isSubscribed(record)
          ? { plan: record.plan, interval: record.interval, status: record.status, periodEnd: record.periodEnd, endsAt: record.endsAt }
          : null,
      /** Until when the workspace has a plan it doesn't pay for. */
      givenUntil: grant && grant.plan === plan ? grant.until : null,
      canManage: plan !== null && caller.kind === 'session' && caller.role === 'owner',
      hasInvoices: record !== null,
      /** This calendar month (UTC), and what is live now. */
      usage: { aiReplies, people, ...live },
      publishingPaused,
    };
  };

  app.get('/v1/billing', async (c) => c.json(billing ? await billingStatus(c, billing) : { enabled: false }));

  /** Changes to a plan spend someone's money, so they take a signed-in owner. No key can make them. */
  const asOwner = async (c: Context<AppEnv>, run: (on: Billing, billingPage: string) => Promise<Response>): Promise<Response> => {
    if (!billing) return c.json({ error: 'This server has no paid plans' }, 404);
    const caller = c.get('caller');
    if (caller.kind !== 'session' || caller.role !== 'owner') return c.json({ error: 'Only an owner of the workspace can change its plan' }, 403);
    if ((await billing.planOf(c.get('ws').id)) === null) return c.json({ error: 'This workspace has no plan to change' }, 409);
    try {
      // The origin was checked with the session: it is Studio's.
      return await run(billing, `${c.req.header('Origin')}/?page=settings&section=billing`);
    } catch (err) {
      console.error('[kopees] billing failed:', err instanceof Error ? err.message : err);
      return c.json({ error: "The payment page can't be opened right now. Nothing was charged. Try again in a few minutes." }, 502);
    }
  };

  app.post('/v1/billing/checkout', (c) =>
    asOwner(c, async (on, billingPage) => {
      const body = (await c.req.json().catch(() => null)) as { plan?: unknown; interval?: unknown } | null;
      const { plan, interval } = body ?? {};
      if (!isPaidPlan(plan) || !isInterval(interval)) return c.json({ error: 'Send a "plan" (pro or team) and an "interval" (month or year)' }, 400);
      const page = await on.checkout(c.get('ws').id, plan, interval, billingPage);
      if (page === 'subscribed') {
        return c.json({ error: 'This workspace already has a paid plan. Change it with “Manage plan”.', code: 'subscribed' }, 409);
      }
      return c.json(page);
    }),
  );

  app.post('/v1/billing/portal', (c) =>
    asOwner(c, async (on, billingPage) => {
      const page = await on.portal(c.get('ws').id, billingPage);
      return page ? c.json(page) : c.json({ error: 'This workspace never had a paid plan' }, 409);
    }),
  );

  /** Asks Stripe for the plan now, for someone who just came back from its pages. */
  app.post('/v1/billing/refresh', (c) =>
    asOwner(c, async (on) => {
      await on.refresh(c.get('ws').id);
      return c.json(await billingStatus(c, on));
    }),
  );

  app.post(BILLING_WEBHOOK, async (c) => {
    if (!billing) return c.json({ error: 'This server has no paid plans' }, 404);
    try {
      const received = await billing.receive(await c.req.text(), c.req.header('Stripe-Signature'));
      return received ? c.json({ received }) : c.json({ error: 'Invalid signature' }, 400);
    } catch (err) {
      // Stripe sends the event again later.
      console.error('[kopees] billing event failed:', err instanceof Error ? err.message : err);
      return c.json({ error: 'Try again later' }, 500);
    }
  });

  // -------------------------------------------------------------------------
  // Live Studio Workspace Sync & Real-Time SSE Bridge (/v1/workspace/*)
  // -------------------------------------------------------------------------
  app.get('/v1/workspace', async (c) => {
    return c.json(await draftOf(c).getSnapshot());
  });

  app.put('/v1/workspace', async (c) => {
    let body: {
      flow?: unknown;
      source?: 'studio' | 'mcp';
      actor?: string;
      summary?: string;
      studioState?: Partial<StudioViewState>;
      pushHistory?: boolean;
    };
    try {
      body = (await c.req.json()) as typeof body;
    } catch {
      return c.json({ error: 'Invalid JSON body' }, 400);
    }

    const parsed = FlowSchema.safeParse(body.flow);
    if (!parsed.success) {
      return c.json({ error: 'Invalid flow schema', issues: parsed.error.flatten() }, 400);
    }

    const snapshot = await draftOf(c).syncFlow(parsed.data, {
      source: body.source ?? (body.actor === 'studio' ? 'studio' : 'mcp'),
      actor: body.actor ?? 'studio',
      summary: body.summary ?? 'Synced flow',
      studioPatch: body.studioState,
      pushHistory: body.pushHistory,
    });
    return c.json(snapshot);
  });

  app.post('/v1/workspace/studio-state', async (c) => {
    let body: {
      studioState?: Partial<StudioViewState>;
      summary?: string;
      actor?: string;
      source?: 'studio' | 'mcp';
    };
    try {
      body = (await c.req.json()) as typeof body;
    } catch {
      return c.json({ error: 'Invalid JSON body' }, 400);
    }
    const snapshot = await draftOf(c).updateStudioState(body.studioState ?? {}, {
      summary: body.summary,
      actor: body.actor,
      source: body.source ?? (body.actor === 'studio' ? 'studio' : 'mcp'),
    });
    return c.json(snapshot);
  });

  app.post('/v1/workspace/undo', async (c) => {
    const body = (await c.req.json().catch(() => ({}))) as { actor?: string };
    return c.json(await draftOf(c).undo(body.actor ?? 'mcp-agent'));
  });

  app.post('/v1/workspace/redo', async (c) => {
    const body = (await c.req.json().catch(() => ({}))) as { actor?: string };
    return c.json(await draftOf(c).redo(body.actor ?? 'mcp-agent'));
  });

  app.post('/v1/workspace/activity', async (c) => {
    let entry: AgentActivityEntry;
    try {
      entry = (await c.req.json()) as AgentActivityEntry;
    } catch {
      return c.json({ error: 'Invalid JSON body' }, 400);
    }
    await draftOf(c).recordActivity(entry);
    return c.json({ ok: true }, 201);
  });

  app.get('/v1/workspace/events', async (c) => {
    const flows = c.get('ws').flows;
    // A named draft streams that flow. Otherwise the stream follows whichever flow is current.
    const named = c.get('draft');
    const encoder = new TextEncoder();
    let unsubscribe: (() => void) | null = null;
    let keepAlive: ReturnType<typeof setInterval> | null = null;

    const initialSnapshot = await draftOf(c).getSnapshot();

    const stream = new ReadableStream<Uint8Array>({
      start(controller) {
        const sendEvent = (event: string, data: unknown) => {
          const frame = `event: ${event}\ndata: ${JSON.stringify(data)}\n\n`;
          controller.enqueue(encoder.encode(frame));
        };

        sendEvent('workspace_snapshot', initialSnapshot);

        const listener = (evt: WorkspaceEvent) => {
          try {
            sendEvent(evt.type, evt);
          } catch {
            // Stream already closed
          }
        };
        unsubscribe = named ? named.subscribe(listener) : flows.followCurrent(listener);

        keepAlive = setInterval(() => {
          try {
            controller.enqueue(encoder.encode(': keep-alive\n\n'));
          } catch {
            if (keepAlive) clearInterval(keepAlive);
          }
        }, 20_000);
      },
      cancel() {
        if (keepAlive) clearInterval(keepAlive);
        if (unsubscribe) unsubscribe();
      },
    });

    return new Response(stream, {
      headers: {
        'Content-Type': 'text/event-stream',
        'Cache-Control': 'no-cache, no-transform',
        Connection: 'keep-alive',
        'X-Accel-Buffering': 'no',
      },
    });
  });

  /**
   * Edge-cached SDK config delivery endpoint.
   * Supports ETag / 304 Not Modified and deterministic A/B bucketing.
   */
  app.get('/v1/flows/:placement', async (c) => {
    const ws = c.get('ws');
    const response = respondWithFlow(c, await ws.repo.getPlacement(c.req.param('placement')));
    const heartbeat = flowFetchHeartbeat(c, response, c.get('caller').keyPrefix);
    if (heartbeat) runInBackground(c, ws.health.record(heartbeat));
    return response;
  });

  /**
   * Batched analytics ingestion endpoint (fire-and-forget from SDK).
   */
  app.post('/v1/events', async (c) => {
    const batch = await readEvents(c);
    if (batch instanceof Response) return batch;

    const ws = c.get('ws');
    await ws.repo.recordEvents(batch.events, batch.platform, Date.now(), batch.appVersion);

    const heartbeats = eventHeartbeats(c, batch.events, c.get('caller').keyPrefix);
    if (heartbeats.length > 0) runInBackground(c, Promise.all(heartbeats.map((h) => ws.health.record(h))));
    return c.json({ accepted: batch.events.length }, 202);
  });

  /**
   * Studio API: list placements & read funnel analytics
   */
  app.get('/v1/studio/placements', async (c) => {
    const { repo } = c.get('ws');
    const [placements, published] = await Promise.all([repo.listPlacements(), repo.listPublishers()]);
    const publishers = published.flatMap(({ placement, variantId, by }) => {
      const publisher = publisherOf(by);
      return publisher ? [{ placement, variantId, ...publisher }] : [];
    });
    return c.json({ placements, publishers });
  });

  app.get('/v1/studio/analytics/:placement', async (c) => {
    const placement = c.req.param('placement');
    const platform = z.enum(SPLIT_PLATFORMS).optional().safeParse(c.req.query('platform'));
    if (!platform.success) return c.json({ error: 'platform is ios or android' }, 400);
    return c.json({ placement, variants: await c.get('ws').repo.getFunnel(placement, platform.data) });
  });

  /** The first day a plan shows: twice its days, because charts compare a period with the one before it. */
  const withinPlan = async (workspaceId: string, from: string): Promise<{ from: string; historyDays: number | null }> => {
    const historyDays = (await billing?.limitsOf(workspaceId))?.historyDays ?? null;
    const oldest = historyDays === null ? '' : dayOf(Date.now() - 2 * historyDays * 86_400_000);
    return { from: from > oldest ? from : oldest, historyDays };
  };

  /** The days of every placement in one answer, for the Overview. */
  app.get('/v1/studio/daily', async (c) => {
    const query = DailyQuery.safeParse({ from: c.req.query('from'), to: c.req.query('to') });
    if (!query.success) return c.json({ error: `Send "from" and "to" as YYYY-MM-DD, at most ${MAX_DAILY_DAYS} days apart` }, 400);
    const { id, repo } = c.get('ws');
    const { from, historyDays } = await withinPlan(id, query.data.from);
    return c.json({ daily: await repo.getDailyOfAll(from, query.data.to), historyDays });
  });

  /** People per day who first reached each step, and what changed on those days. The Analytics page adds them up. */
  app.get('/v1/studio/analytics/:placement/daily', async (c) => {
    const query = DailyQuery.safeParse({ from: c.req.query('from'), to: c.req.query('to') });
    if (!query.success) return c.json({ error: `Send "from" and "to" as YYYY-MM-DD, at most ${MAX_DAILY_DAYS} days apart` }, 400);
    const placement = c.req.param('placement');
    const { id, repo } = c.get('ws');
    const { to } = query.data;
    const { from, historyDays } = await withinPlan(id, query.data.from);
    const [daily, changes] = await Promise.all([repo.getDaily(placement, from, to), repo.listChanges(placement, from, to)]);
    return c.json({
      placement,
      daily: daily.map(({ placement: _same, ...count }) => count),
      changes: changes.map(({ placement: _same, by: _by, ...change }) => change),
      /** How many days the plan shows, or null for all. */
      historyDays,
    });
  });

  /** When each version of a placement's flows was published, to tell their results apart. */
  app.get('/v1/studio/analytics/:placement/versions', async (c) => c.json({ versions: await c.get('ws').repo.listVersions(c.req.param('placement')) }));

  /** A flow as it was published, so its results can show the screens it had. */
  app.get('/v1/studio/analytics/:placement/versions/:variantId/:version', async (c) => {
    const { placement, variantId, version } = c.req.param();
    const flow = await c.get('ws').repo.getVersion(placement, variantId, Number(version));
    return flow ? c.json({ flow }) : c.json({ error: 'This version wasn’t kept' }, 404);
  });

  /**
   * Studio API: live SDK health. Which apps have the SDK installed, whether they get
   * their flow, and whether analytics arrive. Updates stream over /v1/workspace/events
   * as `sdk_heartbeat` events.
   */
  app.get('/v1/studio/sdk-status', async (c) => {
    return c.json({ installs: await c.get('ws').health.list(), serverTime: new Date().toISOString() });
  });

  // -------------------------------------------------------------------------
  // API keys (/v1/keys): secret keys for Studio, MCP and publishing; publishable keys
  // for mobile apps. Needs a secret key. Full keys are shown once, at creation.
  // -------------------------------------------------------------------------
  const keysUnavailable = (c: Context) =>
    c.json(
      {
        error: 'API keys need a key store. This server runs with only the STUDIO_API_KEY workspace key.',
        docs: 'https://github.com/kopees-org/kopees/blob/main/docs/SELF_HOSTING.md#api-keys',
      },
      501,
    );

  app.get('/v1/keys', async (c) => {
    if (!keys) return keysUnavailable(c);
    return c.json({ keys: await keys.listKeys(c.get('caller').workspaceId) });
  });

  app.post('/v1/keys', async (c) => {
    if (!keys) return keysUnavailable(c);
    const body = (await c.req.json().catch(() => null)) as { kind?: unknown; name?: unknown } | null;
    const kind = body?.kind;
    if (typeof kind !== 'string' || !KEY_KINDS.includes(kind as ApiKeyKind)) {
      return c.json({ error: 'Body must include "kind": "secret" or "publishable"' }, 400);
    }
    const name = typeof body?.name === 'string' ? body.name.trim().slice(0, 80) || null : null;
    const caller = c.get('caller');
    const created = await keys.createKey(caller.workspaceId, kind as ApiKeyKind, name, actorOf(caller));
    return c.json({ key: created.key, record: created.record }, 201);
  });

  app.delete('/v1/keys/:id', async (c) => {
    if (!keys) return keysUnavailable(c);
    const caller = c.get('caller');
    const id = c.req.param('id');
    const record = (await keys.listKeys(caller.workspaceId)).find((k) => k.id === id);
    if (!record || !(await keys.revokeKey(caller.workspaceId, id, actorOf(caller)))) {
      return c.json({ error: 'Key not found' }, 404);
    }
    callers.forget(record.prefix);
    return c.json({ revoked: true, id });
  });

  /**
   * Deletes the workspace's raw events and the list of who was counted. Totals stay. It can't
   * be undone, so not everyone may (see `mayDeleteEvents`).
   */
  app.delete('/v1/studio/raw-events', async (c) => {
    const caller = c.get('caller');
    if (!mayDeleteEvents(caller)) return c.json({ error: 'Only an owner signed in to Studio can delete raw events' }, 403);
    await c.get('ws').repo.deleteRawEvents();
    console.log('Raw events deleted', { workspace: caller.workspaceId, by: actorOf(caller) });
    return c.body(null, 204);
  });

  /**
   * Deletes what is stored about one app user, for someone who asks the app's company to. The
   * id is in the body, because addresses end up in logs.
   */
  app.delete('/v1/studio/people', async (c) => {
    const caller = c.get('caller');
    if (!mayDeleteEvents(caller)) return c.json({ error: "Only an owner signed in to Studio can delete a person's data" }, 403);
    const parsed = DeletePersonBody.safeParse(await c.req.json().catch(() => null));
    if (!parsed.success) return c.json({ error: 'Send the id your app gives this person as "userId" (1 to 128 characters)' }, 400);
    const result = await c.get('ws').repo.deletePerson(parsed.data.userId);
    console.log("A person's data deleted", { workspace: caller.workspaceId, by: actorOf(caller) });
    return c.json(result);
  });

  // -------------------------------------------------------------------------
  // Uploaded files (/v1/files)
  // -------------------------------------------------------------------------

  const filesOff = (c: Context) => c.json({ error: 'Uploads aren’t set up on this server' }, 501);

  /** The workspace's files, newest first, with the flows that use each one. */
  app.get('/v1/files', async (c) => {
    if (!options.files) return filesOff(c);
    const { id, repo, flows } = c.get('ws');
    const [files, placements, drafts, brand] = await Promise.all([
      options.files.list(id),
      repo.listPlacements(),
      flows.pageWithFlows().then((page) => page.drafts),
      options.brand?.list(id) ?? [],
    ]);
    const branded = new Set(brand.flatMap((a) => [a.file, a.details.still]));
    const live = JSON.stringify(placements);
    const texts = drafts.map((d) => ({ name: d.name, text: JSON.stringify(d.flow) }));
    return c.json({
      limits: FILE_LIMITS,
      files: files
        .sort((a, b) => b.uploadedAt.localeCompare(a.uploadedAt))
        .map((f) => {
          const path = filePath(id, f.file);
          return { ...f, path, brand: branded.has(f.file), live: live.includes(path), usedIn: texts.filter((d) => d.text.includes(path)).map((d) => d.name) };
        }),
    });
  });

  /** The body is the file itself; `?name=` is what to call it. `?documents=1` takes PDFs and texts too. */
  app.post('/v1/files', async (c) => {
    if (!options.files) return filesOff(c);
    const { id } = c.get('ws');
    try {
      const stored = await saveFile(options.files, id, new Uint8Array(await c.req.arrayBuffer()), c.req.query('name') ?? '', { documents: c.req.query('documents') === '1' });
      return c.json({ file: { ...stored, path: filePath(id, stored.file) } }, 201);
    } catch (err) {
      if (err instanceof FileError) return c.json({ error: err.message }, err.status);
      throw err;
    }
  });

  app.delete('/v1/files/:file', async (c) => {
    if (!options.files) return filesOff(c);
    const file = c.req.param('file');
    if (!isFileName(file)) return c.json({ error: 'File not found' }, 404);
    const { id, repo } = c.get('ws');
    if (JSON.stringify(await repo.listPlacements()).includes(filePath(id, file))) {
      return c.json({ error: 'A live flow uses this file. Publish the flow without it first.' }, 409);
    }
    await options.files.remove(id, file);
    await options.brand?.remove(id, file);
    return c.body(null, 204);
  });

  // -------------------------------------------------------------------------
  // Brand assets (/v1/brand): the files a team builds its flows with
  // -------------------------------------------------------------------------
  const brandOff = (c: Context) => c.json({ error: 'Brand assets aren’t set up on this server' }, 501);

  app.get('/v1/brand', async (c) => {
    if (!options.files || !options.brand) return brandOff(c);
    const { id } = c.get('ws');
    const assets = await options.brand.list(id);
    return c.json({ limits: BRAND_LIMITS, assets: assets.map((a) => ({ ...a, path: filePath(id, a.file) })) });
  });

  /** Makes an uploaded file a brand asset, or changes its role, name and note. */
  app.put('/v1/brand/:file', async (c) => {
    if (!options.files || !options.brand) return brandOff(c);
    const file = c.req.param('file');
    const parsed = BrandAssetBody.safeParse(await c.req.json().catch(() => null));
    if (!parsed.success) {
      return c.json({ error: `Send a role, a name (up to ${BRAND_LIMITS.nameChars} characters) and, if you like, a note (up to ${BRAND_LIMITS.noteChars})` }, 400);
    }
    const { id } = c.get('ws');
    const assets = await options.brand.list(id);
    const current = assets.find((a) => a.file === file);
    if (!current && assets.length >= BRAND_LIMITS.assets) {
      return c.json({ error: `A workspace can have up to ${BRAND_LIMITS.assets} brand assets. Remove one you don’t use.` }, 409);
    }
    const read = async (name: string) => {
      const body = isFileName(name) ? await options.files!.read(id, name) : null;
      return body && (await bytesOf(body));
    };
    const body = await read(file);
    if (!body) return c.json({ error: 'Upload the file first' }, 404);
    const kind = fileKind(file);
    const moves = kind === 'video' || kind === 'animation';
    const { role, name, note } = parsed.data;
    const still = moves ? (parsed.data.still ?? current?.details.still) : undefined;
    const picture = kind === 'image' ? body : still ? await read(still) : null;
    const seconds = moves || kind === 'sound' ? (parsed.data.seconds ?? current?.details.seconds) : undefined;
    const font = kind === 'font' ? fontInfo(body) : null;
    const size = picture && pictureSize(picture);
    const asset = {
      role: roleOf(file, role),
      name,
      note,
      details: { ...(still && picture && { still }), ...(seconds !== undefined && { seconds }), ...(font && { font }) },
      file,
      width: size?.width ?? null,
      height: size?.height ?? null,
      addedAt: current?.addedAt ?? new Date().toISOString(),
    };
    await options.brand.put(id, asset);
    return c.json({ asset: { ...asset, path: filePath(id, file) } }, current ? 200 : 201);
  });

  /** Takes it off the list. The file stays, because flows may show it. */
  app.delete('/v1/brand/:file', async (c) => {
    if (!options.files || !options.brand) return brandOff(c);
    await options.brand.remove(c.get('ws').id, c.req.param('file'));
    return c.body(null, 204);
  });

  // -------------------------------------------------------------------------
  // Flow library (/v1/studio/drafts): every flow of the workspace, each with its own draft
  // -------------------------------------------------------------------------
  app.get('/v1/studio/drafts', async (c) => {
    const query = DraftsQuery.safeParse(c.req.query());
    if (!query.success) return c.json({ error: '"limit" is 1 to 200, "offset" is 0 or more, and "flows" is 0 or 1' }, 400);
    const { limit, offset, flows } = query.data;
    const library = c.get('ws').flows;
    const range = { offset, limit };
    const { drafts, total } = flows === '0' ? await library.page(range) : await library.pageWithFlows(range);
    return c.json({ drafts, total });
  });

  app.post('/v1/studio/drafts', async (c) => {
    const parsed = CreateDraftBody.safeParse(await c.req.json().catch(() => null));
    if (!parsed.success) return c.json({ error: 'Invalid flow', issues: parsed.error.flatten() }, 400);
    try {
      return c.json({ draft: await c.get('ws').flows.create(parsed.data) }, 201);
    } catch (err) {
      return libraryError(c, err);
    }
  });

  app.patch('/v1/studio/drafts/:id', async (c) => {
    const parsed = UpdateDraftBody.safeParse(await c.req.json().catch(() => null));
    if (!parsed.success) return c.json({ error: 'Send a "name", "archived" or "folder"', issues: parsed.error.flatten() }, 400);
    const { name, archived, folder, actor } = parsed.data;
    const flows = c.get('ws').flows;
    const id = c.req.param('id');
    try {
      // Archiving can be refused, so it goes first: a refusal changes nothing.
      if (archived !== undefined) await flows.setArchived(id, archived);
      if (name !== undefined) await flows.rename(id, name, actor);
      if (folder !== undefined) await flows.setFolder(id, folder);
      return c.json({ draft: (await flows.list()).find((d) => d.draftId === id) });
    } catch (err) {
      return libraryError(c, err);
    }
  });

  app.patch('/v1/studio/folders/:name', async (c) => {
    const parsed = z.object({ name: FolderName }).safeParse(await c.req.json().catch(() => null));
    if (!parsed.success) return c.json({ error: 'Send a "name" of up to 60 characters' }, 400);
    try {
      c.get('ws').flows.renameFolder(c.req.param('name'), parsed.data.name);
      return c.json({ ok: true });
    } catch (err) {
      return libraryError(c, err);
    }
  });

  app.post('/v1/studio/drafts/:id/open', async (c) => {
    const body = (await c.req.json().catch(() => null)) as { actor?: unknown } | null;
    try {
      const draft = await c.get('ws').flows.open(c.req.param('id'), typeof body?.actor === 'string' ? body.actor : 'studio');
      return c.json({ draft });
    } catch (err) {
      return libraryError(c, err);
    }
  });

  /**
   * Studio API: set who sees which published flow, in percentages that add up to 100. `ios` and
   * `android` get their own split when given; otherwise they use `shares`.
   */
  app.put('/v1/studio/placements/:placement/traffic', async (c) => {
    // Like publishing, this changes what live apps show: always require a secret key, even in dev.
    if (!canWrite(c.get('caller'))) return c.json({ error: 'Unauthorized' }, 401);
    const parsed = TrafficBody.safeParse(await c.req.json().catch(() => null));
    if (!parsed.success) return c.json({ error: 'Send "shares", and optionally "ios" and "android"', issues: parsed.error.flatten() }, 400);
    try {
      return c.json({ placement: await c.get('ws').flows.tests.setTraffic(c.req.param('placement'), parsed.data) });
    } catch (err) {
      if (err instanceof TrafficError) return c.json({ error: err.message }, err.status);
      throw err;
    }
  });

  // -------------------------------------------------------------------------
  // A/B tests (/v1/studio/tests). Starting one, or ending it with a winner, changes live apps.
  // -------------------------------------------------------------------------
  app.get('/v1/studio/tests', async (c) => c.json({ tests: await c.get('ws').flows.tests.list() }));

  /** People who reached each step because this audience gave them the flow. Studio's Results tab adds them up. */
  app.get('/v1/studio/tests/:id/counts', async (c) => {
    const { repo } = c.get('ws');
    const id = c.req.param('id');
    const test = (await repo.listTests()).find((t) => t.id === id);
    if (!test) return c.json({ error: 'Test not found' }, 404);
    const counts = await repo.getCampaignCounts(test.placement, id);
    return c.json({ counts: counts.map(({ placement: _same, campaignId: _id, ...count }) => count) });
  });

  const testError = (c: Context, err: unknown): Response => {
    if (err instanceof FlowTestError || err instanceof TrafficError) return c.json({ error: err.message }, err.status);
    throw err;
  };

  app.post('/v1/studio/tests', async (c) => {
    if (!canWrite(c.get('caller'))) return c.json({ error: 'Unauthorized' }, 401);
    const parsed = StartTestBody.safeParse(await c.req.json().catch(() => null));
    if (!parsed.success) return c.json({ error: 'Invalid test', issues: parsed.error.flatten() }, 400);
    try {
      return c.json({ test: await c.get('ws').flows.tests.start(parsed.data) }, 201);
    } catch (err) {
      return testError(c, err);
    }
  });

  for (const action of ['pause', 'resume'] as const) {
    app.post(`/v1/studio/tests/:id/${action}`, async (c) => {
      if (!canWrite(c.get('caller'))) return c.json({ error: 'Unauthorized' }, 401);
      try {
        return c.json({ test: await c.get('ws').flows.tests.setPaused(c.req.param('id'), action === 'pause') });
      } catch (err) {
        return testError(c, err);
      }
    });
  }

  app.put('/v1/studio/tests/:id/shares', async (c) => {
    if (!canWrite(c.get('caller'))) return c.json({ error: 'Unauthorized' }, 401);
    const parsed = SharesBody.safeParse(await c.req.json().catch(() => null));
    if (!parsed.success) return c.json({ error: 'Send "shares", whole percentages by variantId' }, 400);
    try {
      return c.json({ test: await c.get('ws').flows.tests.setShares(c.req.param('id'), parsed.data.shares) });
    } catch (err) {
      return testError(c, err);
    }
  });

  app.patch('/v1/studio/tests/:id', async (c) => {
    if (!canWrite(c.get('caller'))) return c.json({ error: 'Unauthorized' }, 401);
    const parsed = RenameTestBody.safeParse(await c.req.json().catch(() => null));
    if (!parsed.success) return c.json({ error: 'Send a "name" of 1 to 100 characters' }, 400);
    try {
      return c.json({ test: await c.get('ws').flows.tests.rename(c.req.param('id'), parsed.data.name) });
    } catch (err) {
      return testError(c, err);
    }
  });

  // -------------------------------------------------------------------------
  // Campaigns (/v1/studio/campaigns): placements with a name, their audiences (the tests above)
  // and their flows. Creating or renaming one changes nothing in live apps.
  // -------------------------------------------------------------------------
  const campaignError = (c: Context, err: unknown): Response => {
    if (err instanceof CampaignError || err instanceof FlowLibraryError) return c.json({ error: err.message }, err.status);
    throw err;
  };

  app.get('/v1/studio/campaigns', async (c) => c.json({ campaigns: await c.get('ws').flows.overview.list() }));

  app.post('/v1/studio/campaigns', async (c) => {
    if (!canWrite(c.get('caller'))) return c.json({ error: 'Unauthorized' }, 401);
    const parsed = CampaignBody.safeParse(await c.req.json().catch(() => null));
    if (!parsed.success) {
      return c.json({ error: 'Send a "name" and a "placement" of letters, numbers, dots, dashes and underscores (up to 64)' }, 400);
    }
    try {
      return c.json({ campaign: await c.get('ws').flows.overview.create(parsed.data) }, 201);
    } catch (err) {
      return campaignError(c, err);
    }
  });

  app.patch('/v1/studio/campaigns/:placement', async (c) => {
    if (!canWrite(c.get('caller'))) return c.json({ error: 'Unauthorized' }, 401);
    const parsed = RenameTestBody.safeParse(await c.req.json().catch(() => null));
    if (!parsed.success) return c.json({ error: 'Send a "name" of 1 to 100 characters' }, 400);
    try {
      return c.json({ campaign: await c.get('ws').flows.overview.rename(c.req.param('placement'), parsed.data.name) });
    } catch (err) {
      return campaignError(c, err);
    }
  });

  app.delete('/v1/studio/campaigns/:placement', async (c) => {
    if (!canWrite(c.get('caller'))) return c.json({ error: 'Unauthorized' }, 401);
    try {
      await c.get('ws').flows.overview.remove(c.req.param('placement'));
      return c.json({ deleted: true });
    } catch (err) {
      return campaignError(c, err);
    }
  });

  /** Makes a flow available in a campaign. On an empty placement it goes live for everyone. */
  app.post('/v1/studio/campaigns/:placement/flows', async (c) => {
    if (!canWrite(c.get('caller'))) return c.json({ error: 'Unauthorized' }, 401);
    const parsed = AddFlowBody.safeParse(await c.req.json().catch(() => null));
    const placement = z.string().min(1).max(64).safeParse(c.req.param('placement'));
    if (!parsed.success || !placement.success) return c.json({ error: 'Send a "draftId"' }, 400);
    try {
      return c.json({ variantId: (await c.get('ws').flows.addToPlacement(parsed.data.draftId, placement.data, actorOf(c.get('caller')))).variantId });
    } catch (err) {
      return campaignError(c, err);
    }
  });

  /** The order campaigns are checked in. A person gets the first one that's for them. */
  app.put('/v1/studio/placements/:placement/campaign-order', async (c) => {
    if (!canWrite(c.get('caller'))) return c.json({ error: 'Unauthorized' }, 401);
    const parsed = OrderBody.safeParse(await c.req.json().catch(() => null));
    if (!parsed.success) return c.json({ error: 'Send "ids", the campaigns in their new order' }, 400);
    try {
      await c.get('ws').flows.tests.reorder(c.req.param('placement'), parsed.data.ids);
      return c.json({ tests: await c.get('ws').flows.tests.list() });
    } catch (err) {
      return testError(c, err);
    }
  });

  app.post('/v1/studio/tests/:id/end', async (c) => {
    if (!canWrite(c.get('caller'))) return c.json({ error: 'Unauthorized' }, 401);
    const parsed = EndTestBody.safeParse(await c.req.json().catch(() => null));
    if (!parsed.success) return c.json({ error: 'Send {} or a "winner"' }, 400);
    try {
      return c.json({ test: await c.get('ws').flows.tests.end(c.req.param('id'), parsed.data.winner) });
    } catch (err) {
      return testError(c, err);
    }
  });

  /**
   * Studio API: publish a validated flow OTA (protected by API key)
   */
  app.post('/v1/studio/placements/:placement/publish', async (c) => {
    // Publishing changes what live apps show: always require a secret key, even in dev.
    if (!canWrite(c.get('caller'))) {
      return c.json({ error: 'Unauthorized' }, 401);
    }

    let body: unknown;
    try {
      body = await c.req.json();
    } catch {
      return c.json({ error: 'Invalid JSON body' }, 400);
    }

    const parsed = FlowSchema.safeParse(body);
    if (!parsed.success) {
      return c.json({ error: 'Invalid flow schema', issues: parsed.error.flatten() }, 400);
    }

    const graphIssues = validateFlowGraph(parsed.data);
    if (graphIssues.length > 0) {
      return c.json(
        {
          error: 'Flow has broken connections and cannot be published.',
          graphIssues,
        },
        400,
      );
    }

    const placement = c.req.param('placement');
    let flow = parsed.data;
    const draftId = c.req.query('draft');
    if (draftId) {
      try {
        flow = await c.get('ws').flows.inOwnSlot(draftId, { ...flow, placement });
      } catch (err) {
        return libraryError(c, err);
      }
    }
    const updated = await publishEverywhere(c.get('ws').repo, placement, flow, actorOf(c.get('caller')));
    return c.json({ placement: updated, variantId: flow.variantId }, 200);
  });

  return app;
}
