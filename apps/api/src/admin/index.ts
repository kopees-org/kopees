/**
 * The admin of the whole server: `/v1/admin/*` (docs/ADMIN.md). Off unless ADMIN_EMAIL is set.
 *
 * Only a browser signed in with exactly that address gets in, and the database is asked on every
 * request. API keys never work here. Everyone else gets the 404 of an address that doesn't exist.
 */
import { Hono, type Context } from 'hono';
import { bodyLimit } from 'hono/body-limit';
import { cors } from 'hono/cors';
import { secureHeaders } from 'hono/secure-headers';
import { adminEmailFrom, isAdmin } from '../adminEmail.js';
import { readSessionCookie, type AuthStore } from '../auth.js';
import { PAID_STATUSES, isPaidPlan, planById, type Billing } from '../billing/index.js';
import { StripeError } from '../billing/stripe.js';
import type { SqlDatabase } from '../db/sql.js';
import { hashKey, type KeyStore } from '../keys.js';
import { MemoryRateLimiter, RATE_RULES, defaultClientIp, rateLimit, type RateLimiter } from '../rateLimit.js';
import type { RestoreWorkspaceResult } from '../erase.js';
import { AdminStore, WORKSPACE_FILTERS, WORKSPACE_SORTS, type WorkspaceRow } from './store.js';

export { adminEmailFrom } from '../adminEmail.js';
export { isAiPaused } from './store.js';

const DAY_MS = 86_400_000;
const RANGES = [7, 28, 91, 364];
const MAX_GRANT_MS = 2 * 365 * DAY_MS;
/** Workspaces asked for their number of people at once, and in total. */
const ASK_AT_ONCE = 10;
const ASK_LIMIT = 200;
const PEOPLE_CACHE_MS = 10 * 60_000;

export interface AdminOptions {
  /** ADMIN_EMAIL: the one address that gets in. */
  email: string;
  db: SqlDatabase;
  auth: Pick<AuthStore, 'getSession'> & { restoreWorkspace(userId: string, workspaceId: string, actor?: string): Promise<RestoreWorkspaceResult> };
  keys: KeyStore;
  billing?: Billing;
  /** Studio's origin, which may send the cookie from another address. */
  studioUrl?: string;
  /** How many people opened a workspace's flows in each month (`2026-12`). Only the totals leave the workspace's region. */
  people: (workspaceId: string, months: string[]) => Promise<number[]>;
  /** Event batches that couldn't be counted and wait for another try. Absent without an archive. */
  failedBatches?: () => Promise<number>;
  /** What this server has set up, to show. Never a secret. */
  setup: { signIn: string[]; email: boolean; aiModel: string | null; regions: readonly string[] };
  limiter?: RateLimiter;
  clientIp?: (c: Context) => string;
}

type Env = { Variables: { actor: string } };

/** US dollars a month at the list price. A yearly plan counts as a twelfth a month. Nothing while the payment for this period is refunded. */
function monthlyPrice({ subscription, refunded }: WorkspaceRow): number {
  if (!subscription || refunded || !PAID_STATUSES.has(subscription.status)) return 0;
  const { price } = planById(subscription.plan);
  return subscription.interval === 'year' ? price.year / 12 : price.month;
}

const pick = <T extends string>(value: string | undefined, options: readonly T[]): T => options.find((o) => o === value) ?? options[0]!;
const offsetOf = (c: Context) => Math.min(1_000_000, Math.max(0, Math.trunc(Number(c.req.query('offset'))) || 0));
const searchOf = (c: Context) => (c.req.query('q') ?? '').trim().slice(0, 100);
const rangeOf = (c: Context) => RANGES.find((r) => String(r) === c.req.query('days')) ?? 28;
const noteOf = (note: unknown) => (typeof note === 'string' ? note.trim().slice(0, 200) : '');
const jsonOf = async (c: Context) => ((await c.req.json().catch(() => null)) ?? {}) as Record<string, unknown>;

export function createAdminApp(options: AdminOptions): Hono<Env> {
  const { billing, keys } = options;
  const store = new AdminStore(options.db);
  const adminEmail = adminEmailFrom(options.email);
  const studio = options.studioUrl?.replace(/\/+$/, '');
  const app = new Hono<Env>();
  const notFound = (c: Context) => c.json({ error: 'Not found' }, 404);

  app.use('*', secureHeaders());
  app.use(
    '*',
    cors({
      origin: (origin) => (origin === studio ? origin : null),
      credentials: true,
      allowMethods: ['GET', 'POST', 'PUT', 'DELETE'],
      allowHeaders: ['Content-Type', 'X-Kopees-Workspace'],
    }),
  );
  app.use('*', rateLimit(options.limiter ?? new MemoryRateLimiter(), RATE_RULES.admin, options.clientIp ?? defaultClientIp));
  app.use('*', bodyLimit({ maxSize: 4096, onError: (c) => c.json({ error: 'Request is too large' }, 413) }));
  app.use('*', async (c, next) => {
    c.header('Cache-Control', 'no-store');
    const token = readSessionCookie(c);
    const session = token ? await options.auth.getSession(await hashKey(token)) : null;
    if (!session || !isAdmin(session.user.email, adminEmail)) return notFound(c);
    if (c.req.method !== 'GET') {
      // Cookies ride along on cross-site requests, so writes must come from Studio itself.
      const origin = c.req.header('Origin');
      if (!origin || (origin !== studio && origin !== new URL(c.req.url).origin)) return c.json({ error: 'Cross-site request blocked' }, 403);
    }
    c.set('actor', `admin:${session.user.id}`);
    return next();
  });
  app.notFound(notFound);
  app.onError((err, c) => {
    console.error('[kopees] admin request failed:', err);
    return c.json({ error: 'Something went wrong on the server. Its log says what.' }, 500);
  });

  const stripeFailed = (c: Context, err: unknown) => {
    if (!(err instanceof StripeError) && !(err instanceof Error && err.name === 'TimeoutError')) throw err;
    console.error('[kopees] reading payments from Stripe failed:', err.message);
    const noAccess = err instanceof StripeError && (err.status === 401 || err.status === 403);
    return c.json({ error: noAccess ? 'The server’s Stripe key may not read invoices. Give it that permission in Stripe.' : 'Stripe didn’t answer.' }, 502);
  };

  const revenue = async () => {
    const customers = await store.customers();
    const paying = customers.filter((w) => monthlyPrice(w) > 0);
    return {
      customers: customers.map((w) => ({ ...w, monthly: monthlyPrice(w) })),
      monthly: paying.reduce((sum, w) => sum + monthlyPrice(w), 0),
      paying: paying.length,
    };
  };

  app.get('/v1/admin/overview', async (c) => {
    const days = rangeOf(c);
    const [growth, { monthly, paying }, aiPaused] = await Promise.all([store.growth(days), revenue(), store.aiPaused()]);
    return c.json({ days, today: new Date().toISOString().slice(0, 10), ...growth, revenue: billing ? { monthly, paying } : null, aiPaused });
  });

  let people: { at: number; body: object } | null = null;
  app.get('/v1/admin/people', async (c) => {
    if (people && Date.now() - people.at < PEOPLE_CACHE_MS) return c.json(people.body);
    const now = new Date();
    const lastMonth = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() - 1, 1)).toISOString();
    const months = [now.toISOString().slice(0, 7), lastMonth.slice(0, 7)];
    // Only workspaces whose app was there since last month can have people to count.
    const { rows, total } = await store.connected(lastMonth, ASK_LIMIT);
    const counted: Array<{ id: string; name: string; plan: string; people: number; before: number; limit: number | null }> = [];
    let failed = 0;
    for (let i = 0; i < rows.length; i += ASK_AT_ONCE) {
      await Promise.all(
        rows.slice(i, i + ASK_AT_ONCE).map(async ({ id, name, plan }) => {
          try {
            const [count = 0, before = 0] = await options.people(id, months);
            counted.push({ id, name, plan, people: count, before, limit: billing ? planById(plan).limits.people : null });
          } catch (err) {
            failed += 1;
            console.error('[kopees] counting people failed', id, err);
          }
        }),
      );
    }
    counted.sort((a, b) => b.people - a.people || a.id.localeCompare(b.id));
    const body = {
      month: months[0],
      people: counted.reduce((n, w) => n + w.people, 0),
      before: counted.reduce((n, w) => n + w.before, 0),
      /** Workspaces left out: too many to ask, or one didn't answer. */
      missing: total - rows.length + failed,
      workspaces: counted.slice(0, 20),
      at: now.toISOString(),
    };
    if (failed === 0) people = { at: Date.now(), body };
    return c.json(body);
  });

  app.get('/v1/admin/workspaces', async (c) =>
    c.json(
      await store.workspaces({
        q: searchOf(c),
        filter: pick(c.req.query('filter'), WORKSPACE_FILTERS),
        sort: pick(c.req.query('sort'), WORKSPACE_SORTS),
        offset: offsetOf(c),
      }),
    ),
  );

  app.get('/v1/admin/workspaces/:id', async (c) => {
    const workspace = await store.workspace(c.req.param('id'));
    return workspace ? c.json({ ...workspace, paidPlans: Boolean(billing), stripeTest: billing?.testMode ?? false }) : notFound(c);
  });

  app.get('/v1/admin/users', async (c) => c.json(await store.users({ q: searchOf(c), offset: offsetOf(c) })));

  app.get('/v1/admin/revenue', async (c) => c.json({ enabled: Boolean(billing), testMode: billing?.testMode ?? false, ...(await revenue()) }));

  // Apart from the rest of the revenue, so that works when Stripe doesn't answer.
  app.get('/v1/admin/payments', async (c) => {
    if (!billing) return c.json({ payments: [], more: false });
    try {
      const { payments, more } = await billing.payments(new Date(Date.now() - 365 * DAY_MS));
      return c.json({ payments: await store.withWorkspaces(payments), more });
    } catch (err) {
      return stripeFailed(c, err);
    }
  });

  app.get('/v1/admin/ai', async (c) => {
    const days = rangeOf(c);
    const today = new Date().toISOString().slice(0, 10);
    const [daily, top, paused] = await Promise.all([
      store.aiDays(new Date(Date.now() - (2 * days - 1) * DAY_MS).toISOString().slice(0, 10)),
      store.topAi(new Date(Date.now() - (days - 1) * DAY_MS).toISOString().slice(0, 10)),
      store.aiPaused(),
    ]);
    return c.json({ days, today, model: options.setup.aiModel, paused, daily, top });
  });

  app.get('/v1/admin/health', async (c) => {
    const start = performance.now();
    const health = await store.health();
    const databaseMs = Math.round(performance.now() - start);
    const failedBatches = await options.failedBatches?.().catch(() => null);
    return c.json({
      ...health,
      databaseMs,
      /** Null: couldn't be read. Absent: this server has no archive. */
      failedBatches,
      setup: { ...options.setup, payments: billing ? (billing.testMode ? 'test' : 'live') : 'off' },
    });
  });

  app.get('/v1/admin/log', async (c) => c.json({ log: await store.log() }));

  // ── Changes ──

  /** The workspace in the address, or null after answering for one that isn't there. */
  const target = (c: Context) => store.workspace(c.req.param('id') ?? '');

  app.put('/v1/admin/workspaces/:id/grant', async (c) => {
    if (!billing) return c.json({ error: 'This server has no paid plans' }, 409);
    const { plan, until, note } = await jsonOf(c);
    if (!isPaidPlan(plan)) return c.json({ error: 'Choose Pro or Team' }, 400);
    const end = typeof until === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(until) ? Date.parse(`${until}T23:59:59.999Z`) : NaN;
    if (!(end > Date.now() && end < Date.now() + MAX_GRANT_MS)) return c.json({ error: 'Choose a date from today to two years from now' }, 400);
    const workspace = await target(c);
    if (!workspace) return notFound(c);
    if (workspace.eraseAt) return c.json({ error: 'This workspace was deleted. Restore it first.' }, 409);
    await store.grantPlan(c.get('actor'), workspace.id, {
      plan,
      until: new Date(end).toISOString(),
      note: noteOf(note),
    });
    return c.json({ ok: true });
  });

  app.delete('/v1/admin/workspaces/:id/grant', async (c) => {
    const workspace = await target(c);
    if (!workspace?.grant) return notFound(c);
    await store.endGrant(c.get('actor'), workspace.id);
    return c.json({ ok: true });
  });

  app.post('/v1/admin/workspaces/:id/sync-plan', async (c) => {
    const workspace = await target(c);
    if (!workspace) return notFound(c);
    if (!billing || !workspace.customerId) return c.json({ error: 'This workspace never opened a payment page, so Stripe doesn’t know it' }, 409);
    try {
      await billing.refresh(workspace.id);
    } catch (err) {
      console.error('[kopees] reading a plan from Stripe failed:', err instanceof Error ? err.message : err);
      return c.json({ error: 'Stripe didn’t answer. Nothing changed.' }, 502);
    }
    await store.noteSync(c.get('actor'), workspace.id);
    return c.json({ ok: true });
  });

  // Only a mark in Kopees: no money moves, and the plan stays.
  app.put('/v1/admin/payments/:id/refund', async (c) => {
    const { note } = await jsonOf(c);
    const id = c.req.param('id');
    if (!billing || !/^in_\w+$/.test(id)) return notFound(c);
    try {
      const payment = await billing.payment(id);
      return payment && (await store.markRefunded(c.get('actor'), payment, noteOf(note))) ? c.json({ ok: true }) : notFound(c);
    } catch (err) {
      return stripeFailed(c, err);
    }
  });

  app.delete('/v1/admin/payments/:id/refund', async (c) =>
    (await store.unmarkRefunded(c.get('actor'), c.req.param('id'))) ? c.json({ ok: true }) : notFound(c),
  );

  app.post('/v1/admin/workspaces/:id/restore', async (c) => {
    const workspace = await target(c);
    if (!workspace?.eraseAt) return notFound(c);
    const owner = await store.closedOwner(workspace.id);
    if (!owner) return c.json({ error: 'Its owner deleted their account, so there is nobody to give it back to' }, 409);
    const result = await options.auth.restoreWorkspace(owner, workspace.id, c.get('actor'));
    if (result === 'limit') return c.json({ error: 'Its owner already has as many workspaces as one person can own' }, 409);
    if (result === 'not_found') return c.json({ error: 'It’s too late: this workspace is being erased' }, 409);
    return c.json({ ok: true });
  });

  app.post('/v1/admin/workspaces/:id/keys/:key/revoke', async (c) => {
    const revoked = await keys.revokeKey(c.req.param('id'), c.req.param('key'), c.get('actor'));
    return revoked ? c.json({ ok: true }) : notFound(c);
  });

  app.post('/v1/admin/users/:id/sign-out', async (c) =>
    (await store.signOutEverywhere(c.get('actor'), c.req.param('id'))) ? c.json({ ok: true }) : notFound(c),
  );

  app.put('/v1/admin/ai', async (c) => {
    const { paused } = await jsonOf(c);
    if (typeof paused !== 'boolean') return c.json({ error: 'Send "paused": true or false' }, 400);
    await store.setAiPaused(c.get('actor'), paused);
    return c.json({ ok: true });
  });

  return app;
}
