import { Hono, type Context } from 'hono';
import { cors } from 'hono/cors';
import { secureHeaders } from 'hono/secure-headers';
import { WebStandardStreamableHTTPServerTransport } from '@modelcontextprotocol/sdk/server/webStandardStreamableHttp.js';
import {
  AnalyticsBatchSchema,
  type PlacementConfig,
  CURRENT_SCHEMA_VERSION,
  FlowSchema,
  selectWeightedVariant,
  validateFlowGraph,
} from '@kopees/core';
import {
  MCP_TOOL_CATALOG,
  createKopeesMcpServer,
  executeMcpTool,
  type AgentActivityEntry,
  type StudioViewState,
} from '@kopees/mcp';
import { InMemoryFlowRepository, type FlowRepository } from './store.js';
import { LiveWorkspaceService } from './workspace.js';

export interface ApiOptions {
  repo?: FlowRepository;
  workspace?: LiveWorkspaceService;
  studioApiKey?: string;
  /**
   * When true, every non-public route (/mcp, /v1/workspace/*, /v1/mcp/*, /v1/studio/*)
   * requires the studio API key. Public routes: /health, GET /v1/flows/:placement, POST /v1/events.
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

function isPublicRoute(method: string, path: string): boolean {
  if (method === 'OPTIONS') return true;
  if (path === '/health') return true;
  if (method === 'GET' && path.startsWith('/v1/flows/')) return true;
  if (method === 'POST' && path === '/v1/events') return true;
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

  const selected = selectWeightedVariant(config.variants, userId, placement);
  const flow = selected.flow;

  if (Number.isFinite(maxSchemaVersion) && flow.schemaVersion > maxSchemaVersion) {
    return c.json(
      {
        error: 'SDK schema version too old for this flow; use bundled fallback',
        requiredSchemaVersion: flow.schemaVersion,
      },
      426,
    );
  }

  const etag = `W/"${placement}-${flow.variantId}-v${flow.version}"`;
  const ifNoneMatch = c.req.header('If-None-Match');

  c.header('ETag', etag);
  c.header('X-Flow-Version', String(flow.version));
  c.header('Cache-Control', 'public, max-age=30, stale-while-revalidate=300');

  if (ifNoneMatch && ifNoneMatch === etag) {
    return c.body(null, 304);
  }

  return c.json({ flow });
}

function timingSafeEqual(a: string, b: string): boolean {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) {
    diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  }
  return diff === 0;
}

export function createApiApp(options: ApiOptions = {}) {
  const repo = options.repo ?? new InMemoryFlowRepository();
  const workspace = options.workspace ?? new LiveWorkspaceService(repo);
  const studioApiKey = options.studioApiKey ?? readEnv('STUDIO_API_KEY') ?? 'dev_studio_key';
  const requireAuth = options.requireAuth ?? readEnv('REQUIRE_AUTH') === '1';

  const app = new Hono();

  app.use('*', secureHeaders());
  app.use(
    '*',
    cors({
      origin: '*',
      allowMethods: ['GET', 'POST', 'PUT', 'DELETE', 'OPTIONS'],
      allowHeaders: [
        'Content-Type',
        'Authorization',
        'If-None-Match',
        'X-API-Key',
        'Accept',
        'Mcp-Session-Id',
        'MCP-Protocol-Version',
      ],
      exposeHeaders: ['ETag', 'X-Flow-Version', 'Mcp-Session-Id', 'MCP-Protocol-Version'],
    }),
  );

  if (requireAuth) {
    app.use('*', async (c, next) => {
      if (isPublicRoute(c.req.method, c.req.path)) return next();
      if (!timingSafeEqual(extractApiKey(c), studioApiKey)) {
        return c.json({ error: 'Unauthorized: send your Kopees workspace key as X-API-Key or Authorization: Bearer' }, 401);
      }
      return next();
    });
  }

  // Healthcheck
  app.get('/health', (c) =>
    c.json({
      ok: true,
      schemaVersion: CURRENT_SCHEMA_VERSION,
      mcp: {
        enabled: true,
        endpoint: '/mcp',
        toolCount: MCP_TOOL_CATALOG.length,
        connectedStudios: workspace.getSubscriberCount(),
      },
      timestamp: new Date().toISOString(),
    }),
  );

  // -------------------------------------------------------------------------
  // Official Model Context Protocol (MCP) Streamable HTTP Endpoint (/mcp)
  // Connects directly with Claude Code, Codex, Antigravity, Cursor, Windsurf & VS Code
  // -------------------------------------------------------------------------
  app.get('/mcp', (c) => {
    const accept = c.req.header('Accept') ?? '';
    if (!accept.includes('text/event-stream')) {
      return c.json({
        name: MCP_SERVER_NAME,
        version: '0.1.0',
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
      adapter: workspace,
      actorName: actorHeader,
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
    const snapshot = await workspace.getSnapshot();
    return c.json({
      server: {
        name: MCP_SERVER_NAME,
        version: '0.1.0',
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

    const result = await executeMcpTool(body.tool, body.args ?? {}, workspace, {
      actor: body.actor ?? 'mcp-playground',
    });
    return c.json(result, result.ok ? 200 : 400);
  });

  // -------------------------------------------------------------------------
  // Live Studio Workspace Sync & Real-Time SSE Bridge (/v1/workspace/*)
  // -------------------------------------------------------------------------
  app.get('/v1/workspace', async (c) => {
    return c.json(await workspace.getSnapshot());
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

    const snapshot = await workspace.syncFlow(parsed.data, {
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
    const snapshot = await workspace.updateStudioState(body.studioState ?? {}, {
      summary: body.summary,
      actor: body.actor,
      source: body.source ?? (body.actor === 'studio' ? 'studio' : 'mcp'),
    });
    return c.json(snapshot);
  });

  app.post('/v1/workspace/undo', async (c) => {
    const body = (await c.req.json().catch(() => ({}))) as { actor?: string };
    return c.json(await workspace.undo(body.actor ?? 'mcp-agent'));
  });

  app.post('/v1/workspace/redo', async (c) => {
    const body = (await c.req.json().catch(() => ({}))) as { actor?: string };
    return c.json(await workspace.redo(body.actor ?? 'mcp-agent'));
  });

  app.post('/v1/workspace/activity', async (c) => {
    let entry: AgentActivityEntry;
    try {
      entry = (await c.req.json()) as AgentActivityEntry;
    } catch {
      return c.json({ error: 'Invalid JSON body' }, 400);
    }
    await workspace.recordActivity(entry);
    return c.json({ ok: true }, 201);
  });

  app.get('/v1/workspace/events', async () => {
    const encoder = new TextEncoder();
    let unsubscribe: (() => void) | null = null;
    let keepAlive: ReturnType<typeof setInterval> | null = null;

    const initialSnapshot = await workspace.getSnapshot();

    const stream = new ReadableStream<Uint8Array>({
      start(controller) {
        const sendEvent = (event: string, data: unknown) => {
          const frame = `event: ${event}\ndata: ${JSON.stringify(data)}\n\n`;
          controller.enqueue(encoder.encode(frame));
        };

        sendEvent('workspace_snapshot', initialSnapshot);

        unsubscribe = workspace.subscribe((evt) => {
          try {
            sendEvent(evt.type, evt);
          } catch {
            // Stream already closed
          }
        });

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
  app.get('/v1/flows/:placement', async (c) =>
    respondWithFlow(c, await repo.getPlacement(c.req.param('placement'))),
  );

  /**
   * Batched analytics ingestion endpoint (fire-and-forget from SDK).
   */
  app.post('/v1/events', async (c) => {
    let body: unknown;
    try {
      body = await c.req.json();
    } catch {
      return c.json({ error: 'Invalid JSON body' }, 400);
    }

    const parsed = AnalyticsBatchSchema.safeParse(body);
    if (!parsed.success) {
      return c.json({ error: 'Validation failed', issues: parsed.error.flatten() }, 400);
    }

    await repo.recordEvents(parsed.data.events);
    return c.json({ accepted: parsed.data.events.length }, 202);
  });

  /**
   * Studio API: list placements & read funnel analytics
   */
  app.get('/v1/studio/placements', async (c) => {
    return c.json({ placements: await repo.listPlacements() });
  });

  app.get('/v1/studio/analytics/:placement', async (c) => {
    const placement = c.req.param('placement');
    return c.json({ placement, variants: await repo.getFunnel(placement) });
  });

  /**
   * Studio API: publish a validated flow OTA (protected by API key)
   */
  app.post('/v1/studio/placements/:placement/publish', async (c) => {
    const providedKey = c.req.header('X-API-Key') ?? '';
    if (!timingSafeEqual(providedKey, studioApiKey)) {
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
    const updated = await repo.saveFlow(placement, parsed.data);
    return c.json({ placement: updated }, 200);
  });

  return app;
}
