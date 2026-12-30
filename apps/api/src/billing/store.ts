import type { SqlDatabase } from '../db/sql.js';
import type { Interval, PaidPlanId } from './plans.js';

/** What Stripe says about a workspace's subscription. */
export interface SubscriptionState {
  subscriptionId: string | null;
  plan: PaidPlanId | null;
  interval: Interval | null;
  /** Stripe's status, such as `active`, `past_due` or `canceled`. */
  status: string | null;
  periodEnd: string | null;
  endsAt: string | null;
}

export interface BillingRecord extends SubscriptionState {
  workspaceId: string;
  customerId: string;
}

/** A plan given for free by the server's admin, until a date. */
export interface PlanGrant {
  plan: PaidPlanId;
  until: string;
}

export interface BillingStore {
  /** The plan the workspace was given, while it lasts. */
  grantOf(workspaceId: string): Promise<PlanGrant | null>;
  get(workspaceId: string): Promise<BillingRecord | null>;
  byCustomer(customerId: string): Promise<BillingRecord | null>;
  /** Remembers the workspace's Stripe customer. A workspace keeps the first one it got. */
  addCustomer(workspaceId: string, customerId: string): Promise<void>;
  /** Saves what Stripe said at `syncedAt` (ms), unless something newer is already saved. */
  save(customerId: string, state: SubscriptionState, syncedAt: number): Promise<void>;
}

const NO_SUBSCRIPTION: SubscriptionState = { subscriptionId: null, plan: null, interval: null, status: null, periodEnd: null, endsAt: null };

/** Local development and tests. */
export class InMemoryBillingStore implements BillingStore {
  private readonly rows = new Map<string, BillingRecord & { syncedAt: number }>();

  /** Giving plans needs the admin, which needs a database. */
  async grantOf(): Promise<null> {
    return null;
  }

  async get(workspaceId: string): Promise<BillingRecord | null> {
    return this.rows.get(workspaceId) ?? null;
  }

  async byCustomer(customerId: string): Promise<BillingRecord | null> {
    return [...this.rows.values()].find((r) => r.customerId === customerId) ?? null;
  }

  async addCustomer(workspaceId: string, customerId: string): Promise<void> {
    if (!this.rows.has(workspaceId)) this.rows.set(workspaceId, { workspaceId, customerId, ...NO_SUBSCRIPTION, syncedAt: 0 });
  }

  async save(customerId: string, state: SubscriptionState, syncedAt: number): Promise<void> {
    const row = [...this.rows.values()].find((r) => r.customerId === customerId);
    if (row && row.syncedAt <= syncedAt) this.rows.set(row.workspaceId, { ...row, ...state, syncedAt });
  }
}

const COLUMNS = `workspace_id AS workspaceId, customer_id AS customerId, subscription_id AS subscriptionId,
  plan, interval, status, period_end AS periodEnd, ends_at AS endsAt`;

/** The `billing` table (migrations/0017) and `plan_grants` (0021): D1 in production, SQLite when self-hosting. */
export class SqlBillingStore implements BillingStore {
  constructor(private readonly db: SqlDatabase) {}

  grantOf(workspaceId: string): Promise<PlanGrant | null> {
    return this.db
      .prepare('SELECT plan, until FROM plan_grants WHERE workspace_id = ? AND until > ?')
      .bind(workspaceId, new Date().toISOString())
      .first<PlanGrant>();
  }

  get(workspaceId: string): Promise<BillingRecord | null> {
    return this.db.prepare(`SELECT ${COLUMNS} FROM billing WHERE workspace_id = ?`).bind(workspaceId).first<BillingRecord>();
  }

  byCustomer(customerId: string): Promise<BillingRecord | null> {
    return this.db.prepare(`SELECT ${COLUMNS} FROM billing WHERE customer_id = ?`).bind(customerId).first<BillingRecord>();
  }

  async addCustomer(workspaceId: string, customerId: string): Promise<void> {
    await this.db
      .prepare('INSERT INTO billing (workspace_id, customer_id) VALUES (?, ?) ON CONFLICT (workspace_id) DO NOTHING')
      .bind(workspaceId, customerId)
      .run();
  }

  async save(customerId: string, state: SubscriptionState, syncedAt: number): Promise<void> {
    await this.db
      .prepare(
        `UPDATE billing SET subscription_id = ?, plan = ?, interval = ?, status = ?, period_end = ?, ends_at = ?, synced_at = ?
          WHERE customer_id = ? AND synced_at <= ?`,
      )
      .bind(state.subscriptionId, state.plan, state.interval, state.status, state.periodEnd, state.endsAt, syncedAt, customerId, syncedAt)
      .run();
  }
}
