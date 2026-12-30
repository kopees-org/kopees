/**
 * What the admin reads and changes in the account database (docs/ADMIN.md). Accounts, plans and
 * counts only: never a flow, a chat, or anything about the people who use a customer's app.
 */
import { PAID_STATUSES, type Interval, type PaidPlanId, type Payment, type PlanId } from '../billing/index.js';
import type { SqlDatabase, SqlValue } from '../db/sql.js';
import { CODES_PER_DAY_TOTAL } from '../emailSignIn.js';
import { regionOf, type Region } from '../regions.js';

const DAY_MS = 86_400_000;
const AI_PAUSED = 'ai_paused';
export const PAGE_SIZE = 50;

export const WORKSPACE_FILTERS = ['all', 'free', 'pro', 'team', 'granted', 'problem', 'deleted'] as const;
export type WorkspaceFilter = (typeof WORKSPACE_FILTERS)[number];
export const WORKSPACE_SORTS = ['newest', 'active', 'ai'] as const;
export type WorkspaceSort = (typeof WORKSPACE_SORTS)[number];

export interface DayCount {
  day: string;
  n: number;
}

export interface WorkspaceRow {
  id: string;
  name: string;
  region: Region | null;
  owner: string | null;
  members: number;
  createdAt: string;
  /** When it will be erased, if it was deleted. */
  eraseAt: string | null;
  /** What it can use now: the bigger of what it pays for and what it was given. */
  plan: PlanId;
  subscription: { plan: PaidPlanId; interval: Interval | null; status: string; periodEnd: string | null; endsAt: string | null } | null;
  /** The payment for the period its subscription is in was marked as refunded. */
  refunded: boolean;
  grant: { plan: PaidPlanId; until: string; note: string } | null;
  /** An app last used one of its keys. */
  appSeenAt: string | null;
  /** The latest sign of use: a key, the AI agent, or a change to the account. */
  activeAt: string | null;
  /** AI replies this month. */
  aiReplies: number;
}

export interface PaymentRow extends Pick<Payment, 'id' | 'at' | 'amount' | 'currency'> {
  workspace: { id: string; name: string };
  /** Marked as refunded by an admin. Stripe isn't asked. */
  refund: { at: string; note: string } | null;
}

export interface UserRow {
  id: string;
  email: string;
  name: string | null;
  createdAt: string;
  providers: string[];
  workspaces: number;
  /** The newest sign-in that is still valid. Older ones are deleted. */
  signedInAt: string | null;
  sessions: number;
}

export interface LogRow {
  at: string;
  actor: string;
  action: string;
  workspaceId: string;
  workspaceName: string;
  target: string | null;
}

const day = (time: number) => new Date(time).toISOString().slice(0, 10);
const paid = [...PAID_STATUSES].map((s) => `'${s}'`).join(', ');
/** Text to find with LIKE, with its wildcards taken literally. */
const contains = (q: string) => `%${q.replace(/[\\%_]/g, '\\$&')}%`;

const PLAN = `CASE
  WHEN g.plan = 'team' OR (b.plan = 'team' AND b.status IN (${paid})) THEN 'team'
  WHEN g.plan = 'pro' OR (b.plan = 'pro' AND b.status IN (${paid})) THEN 'pro'
  ELSE 'free' END`;

/** ?1 is now, ?2 the first day of the month. */
const WORKSPACES = `
  SELECT w.id, w.name, w.created_at, w.erase_at, ${PLAN} AS plan,
         b.plan AS paid_plan, b.interval, b.status, b.period_end, b.ends_at,
         EXISTS (SELECT 1 FROM refunded_payments r WHERE r.workspace_id = w.id AND r.subscription_id = b.subscription_id AND r.covers_until >= b.period_end) AS refunded,
         g.plan AS grant_plan, g.until, g.note,
         (SELECT COUNT(*) FROM memberships m WHERE m.workspace_id = w.id)
           + (SELECT COUNT(*) FROM closed_memberships m WHERE m.workspace_id = w.id) AS members,
         COALESCE(
           (SELECT u.email FROM memberships m JOIN users u ON u.id = m.user_id WHERE m.workspace_id = w.id AND m.role = 'owner' ORDER BY m.created_at LIMIT 1),
           (SELECT u.email FROM closed_memberships m JOIN users u ON u.id = m.user_id WHERE m.workspace_id = w.id AND m.role = 'owner' ORDER BY m.created_at LIMIT 1)
         ) AS owner,
         (SELECT MAX(last_used_at) FROM api_keys k WHERE k.workspace_id = w.id AND k.kind = 'publishable') AS app_seen_at,
         MAX(
           COALESCE((SELECT MAX(last_used_at) FROM api_keys k WHERE k.workspace_id = w.id), ''),
           COALESCE((SELECT MAX(day) FROM agent_usage a WHERE a.workspace_id = w.id AND a.turns > 0), ''),
           COALESCE((SELECT created_at FROM audit_log l WHERE l.workspace_id = w.id AND l.actor NOT LIKE 'admin:%' ORDER BY l.id DESC LIMIT 1), '')
         ) AS active_at,
         (SELECT COALESCE(SUM(turns), 0) FROM agent_usage a WHERE a.workspace_id = w.id AND a.day >= ?2) AS ai_replies
    FROM workspaces w
    LEFT JOIN billing b ON b.workspace_id = w.id
    LEFT JOIN plan_grants g ON g.workspace_id = w.id AND g.until > ?1
   WHERE w.id <> 'default'`;

interface RawWorkspace {
  id: string;
  name: string;
  created_at: string;
  erase_at: string | null;
  plan: PlanId;
  paid_plan: PaidPlanId | null;
  interval: Interval | null;
  status: string | null;
  period_end: string | null;
  ends_at: string | null;
  refunded: number;
  grant_plan: PaidPlanId | null;
  until: string;
  note: string;
  members: number;
  owner: string | null;
  app_seen_at: string | null;
  active_at: string;
  ai_replies: number;
}

const toWorkspace = (r: RawWorkspace): WorkspaceRow => ({
  id: r.id,
  name: r.name,
  region: regionOf(r.id),
  owner: r.owner,
  members: r.members,
  createdAt: r.created_at,
  eraseAt: r.erase_at,
  plan: r.plan,
  subscription: r.paid_plan && r.status ? { plan: r.paid_plan, interval: r.interval, status: r.status, periodEnd: r.period_end, endsAt: r.ends_at } : null,
  refunded: r.refunded === 1,
  grant: r.grant_plan ? { plan: r.grant_plan, until: r.until, note: r.note } : null,
  appSeenAt: r.app_seen_at,
  activeAt: r.active_at || null,
  aiReplies: r.ai_replies,
});

const FILTERS: Record<WorkspaceFilter, string> = {
  all: 'erase_at IS NULL',
  free: "erase_at IS NULL AND plan = 'free'",
  pro: "erase_at IS NULL AND plan = 'pro'",
  team: "erase_at IS NULL AND plan = 'team'",
  granted: 'erase_at IS NULL AND grant_plan IS NOT NULL',
  problem: "status IN ('past_due', 'unpaid', 'incomplete')",
  deleted: 'erase_at IS NOT NULL',
};
const SORTS: Record<WorkspaceSort, string> = { newest: 'created_at DESC', active: 'active_at DESC', ai: 'ai_replies DESC' };

export class AdminStore {
  constructor(private readonly db: SqlDatabase) {}

  private async all<T>(sql: string, ...values: SqlValue[]): Promise<T[]> {
    return (await this.db.prepare(sql).bind(...values).all<T>()).results;
  }

  private async one<T>(sql: string, ...values: SqlValue[]): Promise<T> {
    return (await this.db.prepare(sql).bind(...values).first<T>())!;
  }

  private workspaceValues(now: number): [string, string] {
    return [new Date(now).toISOString(), `${day(now).slice(0, 8)}01`];
  }

  /** Counts for the last `days` days, and the same number of days before, to compare with. */
  async growth(days: number, now = Date.now()) {
    const from = day(now - (2 * days - 1) * DAY_MS);
    const week = new Date(now - 7 * DAY_MS).toISOString();
    const [totals, signUps, workspaces, ai, ways] = await Promise.all([
      this.one<{ users: number; workspaces: number; connected: number; active: number }>(
        `SELECT (SELECT COUNT(*) FROM users) AS users,
                (SELECT COUNT(*) FROM workspaces WHERE id <> 'default' AND deleted_at IS NULL) AS workspaces,
                (SELECT COUNT(DISTINCT k.workspace_id) FROM api_keys k JOIN workspaces w ON w.id = k.workspace_id
                  WHERE k.kind = 'publishable' AND k.last_used_at >= ?1 AND w.id <> 'default' AND w.deleted_at IS NULL) AS connected,
                (SELECT COUNT(*) FROM workspaces w WHERE w.id <> 'default' AND w.deleted_at IS NULL AND (
                   EXISTS (SELECT 1 FROM api_keys k WHERE k.workspace_id = w.id AND k.last_used_at >= ?1)
                   OR EXISTS (SELECT 1 FROM agent_usage a WHERE a.workspace_id = w.id AND a.turns > 0 AND a.day >= substr(?1, 1, 10))
                   OR EXISTS (SELECT 1 FROM audit_log l WHERE l.workspace_id = w.id AND l.created_at >= ?1 AND l.actor NOT LIKE 'admin:%'))) AS active`,
        week,
      ),
      this.all<DayCount>('SELECT substr(created_at, 1, 10) AS day, COUNT(*) AS n FROM users WHERE created_at >= ? GROUP BY 1', from),
      this.all<DayCount>("SELECT substr(created_at, 1, 10) AS day, COUNT(*) AS n FROM workspaces WHERE created_at >= ? AND id <> 'default' GROUP BY 1", from),
      this.aiDays(from),
      this.all<{ provider: string; n: number }>('SELECT provider, COUNT(DISTINCT user_id) AS n FROM oauth_accounts GROUP BY provider ORDER BY n DESC'),
    ]);
    return { totals, signUps, workspaces, ai, ways };
  }

  /** Replies and tokens a day, for every workspace together. */
  aiDays(from: string) {
    return this.all<{ day: string; replies: number; inputTokens: number; outputTokens: number; workspaces: number }>(
      `SELECT day, SUM(turns) AS replies, SUM(input_tokens) AS inputTokens, SUM(output_tokens) AS outputTokens,
              SUM(turns > 0) AS workspaces
         FROM agent_usage WHERE day >= ? GROUP BY day ORDER BY day`,
      from,
    );
  }

  topAi(from: string) {
    return this.all<{ id: string; name: string; replies: number; inputTokens: number; outputTokens: number }>(
      `SELECT a.workspace_id AS id, COALESCE(w.name, a.workspace_id) AS name, SUM(a.turns) AS replies,
              SUM(a.input_tokens) AS inputTokens, SUM(a.output_tokens) AS outputTokens
         FROM agent_usage a LEFT JOIN workspaces w ON w.id = a.workspace_id
        WHERE a.day >= ? GROUP BY a.workspace_id HAVING SUM(a.turns) > 0 ORDER BY SUM(a.output_tokens) DESC, replies DESC LIMIT 10`,
      from,
    );
  }

  async workspaces(
    { q = '', filter = 'all', sort = 'newest', offset = 0 }: { q?: string; filter?: WorkspaceFilter; sort?: WorkspaceSort; offset?: number },
    now = Date.now(),
  ): Promise<{ rows: WorkspaceRow[]; more: boolean }> {
    const rows = await this.all<RawWorkspace>(
      `SELECT * FROM (${WORKSPACES}) AS x
        WHERE ${FILTERS[filter]}
          AND (?3 = '%%' OR x.name LIKE ?3 ESCAPE '\\' OR x.id LIKE ?3 ESCAPE '\\' OR EXISTS (
            SELECT 1 FROM users u WHERE u.email LIKE ?3 ESCAPE '\\' AND (
              EXISTS (SELECT 1 FROM memberships m WHERE m.user_id = u.id AND m.workspace_id = x.id)
              OR EXISTS (SELECT 1 FROM closed_memberships m WHERE m.user_id = u.id AND m.workspace_id = x.id))))
        ORDER BY ${SORTS[sort]}, id LIMIT ?4 OFFSET ?5`,
      ...this.workspaceValues(now),
      contains(q),
      PAGE_SIZE + 1,
      offset,
    );
    return { rows: rows.slice(0, PAGE_SIZE).map(toWorkspace), more: rows.length > PAGE_SIZE };
  }

  /** Every workspace that pays, did, or was given a plan. */
  async customers(now = Date.now()): Promise<WorkspaceRow[]> {
    const rows = await this.all<RawWorkspace>(
      `SELECT * FROM (${WORKSPACES}) WHERE (paid_plan IS NOT NULL AND status IS NOT NULL) OR grant_plan IS NOT NULL ORDER BY created_at DESC`,
      ...this.workspaceValues(now),
    );
    return rows.map(toWorkspace);
  }

  /** The workspaces of these payments' customers, and what was marked. Payments of anyone else are left out. */
  async withWorkspaces(payments: Payment[]): Promise<PaymentRow[]> {
    const [workspaces, marks] = await Promise.all([
      this.all<{ customerId: string; id: string; name: string }>(
        'SELECT b.customer_id AS customerId, w.id, w.name FROM billing b JOIN workspaces w ON w.id = b.workspace_id',
      ),
      this.all<{ id: string; at: string; note: string }>('SELECT payment_id AS id, created_at AS at, note FROM refunded_payments'),
    ]);
    const byCustomer = new Map(workspaces.map(({ customerId, id, name }) => [customerId, { id, name }]));
    const byPayment = new Map(marks.map(({ id, at, note }) => [id, { at, note }]));
    return payments.flatMap(({ id, customerId, at, amount, currency }) => {
      const workspace = byCustomer.get(customerId);
      return workspace ? [{ id, at, amount, currency, workspace, refund: byPayment.get(id) ?? null }] : [];
    });
  }

  /** Open workspaces whose app used its key since `since`, most recent first. */
  async connected(since: string, limit: number, now = Date.now()): Promise<{ rows: WorkspaceRow[]; total: number }> {
    const rows = await this.all<RawWorkspace & { total: number }>(
      `SELECT *, COUNT(*) OVER () AS total FROM (${WORKSPACES}) WHERE erase_at IS NULL AND app_seen_at >= ?3 ORDER BY app_seen_at DESC LIMIT ?4`,
      ...this.workspaceValues(now),
      since,
      limit,
    );
    return { rows: rows.map(toWorkspace), total: rows[0]?.total ?? 0 };
  }

  async workspace(id: string, now = Date.now()) {
    const [row] = await this.all<RawWorkspace>(`SELECT * FROM (${WORKSPACES}) WHERE id = ?3`, ...this.workspaceValues(now), id);
    if (!row) return null;
    const [members, keys, ai, log, extra] = await Promise.all([
      this.all<{ userId: string; email: string; name: string | null; role: string; joinedAt: string }>(
        `SELECT u.id AS userId, u.email, u.name, m.role, m.created_at AS joinedAt FROM (
           SELECT * FROM memberships WHERE workspace_id = ?1 UNION ALL SELECT * FROM closed_memberships WHERE workspace_id = ?1
         ) m JOIN users u ON u.id = m.user_id ORDER BY m.created_at`,
        id,
      ),
      this.all<{ id: string; kind: string; prefix: string; name: string | null; createdAt: string; lastUsedAt: string | null; revokedAt: string | null }>(
        `SELECT id, kind, prefix, name, created_at AS createdAt, last_used_at AS lastUsedAt, revoked_at AS revokedAt
           FROM api_keys WHERE workspace_id = ? ORDER BY revoked_at IS NOT NULL, created_at DESC`,
        id,
      ),
      this.all<DayCount>('SELECT day, turns AS n FROM agent_usage WHERE workspace_id = ? AND day >= ? ORDER BY day', id, day(now - 27 * DAY_MS)),
      this.log({ workspaceId: id }),
      this.one<{ setup_json: string | null; customer_id: string | null }>(
        'SELECT w.setup_json, b.customer_id FROM workspaces w LEFT JOIN billing b ON b.workspace_id = w.id WHERE w.id = ?',
        id,
      ),
    ]);
    const setup = extra.setup_json ? (JSON.parse(extra.setup_json) as { appName?: string; platforms?: string[]; useCase?: string | null }) : null;
    return { ...toWorkspace(row), members, keys, ai, log, setup, customerId: extra.customer_id };
  }

  async users({ q = '', offset = 0 }: { q?: string; offset?: number }, now = Date.now()): Promise<{ rows: UserRow[]; more: boolean }> {
    const rows = await this.all<Omit<UserRow, 'providers'> & { providers: string | null }>(
      `SELECT u.id, u.email, u.name, u.created_at AS createdAt,
              (SELECT GROUP_CONCAT(DISTINCT provider) FROM oauth_accounts a WHERE a.user_id = u.id) AS providers,
              (SELECT COUNT(*) FROM memberships m WHERE m.user_id = u.id) AS workspaces,
              (SELECT MAX(created_at) FROM sessions s WHERE s.user_id = u.id AND s.expires_at > ?1) AS signedInAt,
              (SELECT COUNT(*) FROM sessions s WHERE s.user_id = u.id AND s.expires_at > ?1) AS sessions
         FROM users u WHERE u.email LIKE ?2 ESCAPE '\\' OR u.name LIKE ?2 ESCAPE '\\'
        ORDER BY u.created_at DESC, u.id LIMIT ?3 OFFSET ?4`,
      new Date(now).toISOString(),
      contains(q),
      PAGE_SIZE + 1,
      offset,
    );
    return { rows: rows.slice(0, PAGE_SIZE).map((r) => ({ ...r, providers: r.providers?.split(',') ?? [] })), more: rows.length > PAGE_SIZE };
  }

  /** The audit log, newest first: of one workspace, or of what admins did. */
  log({ workspaceId }: { workspaceId?: string } = {}): Promise<LogRow[]> {
    return this.all<LogRow>(
      `SELECT l.created_at AS at, l.actor, l.action, l.target, l.workspace_id AS workspaceId, w.name AS workspaceName
         FROM audit_log l JOIN workspaces w ON w.id = l.workspace_id
        WHERE ${workspaceId ? 'l.workspace_id = ?' : 'l.actor LIKE ?'} ORDER BY l.id DESC LIMIT 50`,
      workspaceId ?? 'admin:%',
    );
  }

  async health(now = Date.now()) {
    const at = (ms: number) => new Date(now - ms).toISOString();
    const [codes, invites, deleted, migration] = await Promise.all([
      this.one<{ sent: number; used: number }>('SELECT COUNT(*) AS sent, COUNT(used_at) AS used FROM sign_in_codes WHERE created_at > ?', at(DAY_MS)),
      this.one<{ sent: number; accepted: number }>('SELECT COUNT(*) AS sent, COUNT(accepted_at) AS accepted FROM invites WHERE created_at > ?', at(30 * DAY_MS)),
      // The job runs every hour, so after two hours something is wrong.
      this.one<{ waiting: number; overdue: number }>(
        'SELECT COUNT(*) AS waiting, COALESCE(SUM(erase_at < ?), 0) AS overdue FROM workspaces WHERE erase_at IS NOT NULL',
        at(DAY_MS / 12),
      ),
      this.db.prepare('SELECT name FROM d1_migrations ORDER BY id DESC LIMIT 1').first<{ name: string }>(),
    ]);
    return { codes: { ...codes, limit: CODES_PER_DAY_TOTAL }, invites, deleted, migration: migration?.name ?? null };
  }

  // ── Changes. Each is written to the audit log with the change. ──

  private audit(workspaceId: string, actor: string, action: string, target: string, metadata?: unknown) {
    return this.db
      .prepare('INSERT INTO audit_log (workspace_id, actor, action, target, metadata_json) VALUES (?, ?, ?, ?, ?)')
      .bind(workspaceId, actor, action, target, metadata === undefined ? null : JSON.stringify(metadata));
  }

  async grantPlan(actor: string, workspaceId: string, grant: { plan: PaidPlanId; until: string; note: string }): Promise<void> {
    await this.db.batch([
      this.db
        .prepare(
          `INSERT INTO plan_grants (workspace_id, plan, until, note, created_at) VALUES (?, ?, ?, ?, ?)
           ON CONFLICT (workspace_id) DO UPDATE SET plan = excluded.plan, until = excluded.until, note = excluded.note, created_at = excluded.created_at`,
        )
        .bind(workspaceId, grant.plan, grant.until, grant.note, new Date().toISOString()),
      this.audit(workspaceId, actor, 'plan.grant', workspaceId, { plan: grant.plan, until: grant.until }),
    ]);
  }

  async endGrant(actor: string, workspaceId: string): Promise<void> {
    await this.db.batch([
      this.db.prepare('DELETE FROM plan_grants WHERE workspace_id = ?').bind(workspaceId),
      this.audit(workspaceId, actor, 'plan.grant_end', workspaceId),
    ]);
  }

  /** Marks a payment as refunded, or changes the note of one that is. False when it's of no workspace here. */
  async markRefunded(actor: string, payment: Payment, note: string): Promise<boolean> {
    const owner = await this.db.prepare('SELECT workspace_id AS id FROM billing WHERE customer_id = ?').bind(payment.customerId).first<{ id: string }>();
    if (!owner) return false;
    await this.db.batch([
      this.db
        .prepare(
          `INSERT INTO refunded_payments (payment_id, workspace_id, subscription_id, covers_until, note, created_at) VALUES (?, ?, ?, ?, ?, ?)
           ON CONFLICT (payment_id) DO UPDATE SET note = excluded.note`,
        )
        .bind(payment.id, owner.id, payment.subscriptionId, payment.coversUntil, note, new Date().toISOString()),
      this.audit(owner.id, actor, 'payment.refunded', payment.id),
    ]);
    return true;
  }

  /** False when the payment wasn't marked. */
  async unmarkRefunded(actor: string, paymentId: string): Promise<boolean> {
    const mark = await this.db.prepare('SELECT workspace_id AS id FROM refunded_payments WHERE payment_id = ?').bind(paymentId).first<{ id: string }>();
    if (!mark) return false;
    await this.db.batch([
      this.db.prepare('DELETE FROM refunded_payments WHERE payment_id = ?').bind(paymentId),
      this.audit(mark.id, actor, 'payment.not_refunded', paymentId),
    ]);
    return true;
  }

  async noteSync(actor: string, workspaceId: string): Promise<void> {
    await this.audit(workspaceId, actor, 'plan.sync', workspaceId).run();
  }

  /** Someone who owned a deleted workspace and still has an account. */
  async closedOwner(workspaceId: string): Promise<string | null> {
    const row = await this.db
      .prepare("SELECT user_id FROM closed_memberships WHERE workspace_id = ? AND role = 'owner' ORDER BY created_at LIMIT 1")
      .bind(workspaceId)
      .first<{ user_id: string }>();
    return row?.user_id ?? null;
  }

  /** Ends all of someone's sessions. False when there's no such person. */
  async signOutEverywhere(actor: string, userId: string): Promise<boolean> {
    if (!(await this.db.prepare('SELECT 1 FROM users WHERE id = ?').bind(userId).first())) return false;
    await this.db.batch([
      this.db.prepare('DELETE FROM sessions WHERE user_id = ?').bind(userId),
      this.audit('default', actor, 'user.sign_out', userId),
    ]);
    return true;
  }

  async setAiPaused(actor: string, paused: boolean): Promise<void> {
    await this.db.batch([
      this.db
        .prepare('INSERT INTO platform_settings (key, value) VALUES (?, ?) ON CONFLICT (key) DO UPDATE SET value = excluded.value')
        .bind(AI_PAUSED, paused ? '1' : '0'),
      this.audit('default', actor, paused ? 'ai.pause' : 'ai.resume', 'agent'),
    ]);
  }

  aiPaused(): Promise<boolean> {
    return isAiPaused(this.db);
  }
}

/** Whether an admin paused Studio's AI agent on this server. */
export async function isAiPaused(db: SqlDatabase): Promise<boolean> {
  const row = await db.prepare('SELECT value FROM platform_settings WHERE key = ?').bind(AI_PAUSED).first<{ value: string }>();
  return row?.value === '1';
}
