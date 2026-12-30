/**
 * Paid plans through Stripe. Off unless the server has STRIPE_SECRET_KEY, and then no limit
 * applies either: self-hosted servers have no plans (docs/adr/0003-billing.md).
 *
 * Stripe is the source of truth. Whenever something may have changed (an event from Stripe, or
 * someone coming back from its pages) the customer's subscriptions are read again and saved. So
 * events may arrive twice, late or in any order.
 */
import { DEFAULT_WORKSPACE_ID } from '../tenancy.js';
import { PLANS, PLAN_METADATA, isInterval, isPaidPlan, lookupKey, planById, type Interval, type PaidPlanId, type PlanId, type PlanLimits } from './plans.js';
import { StripeClient, StripeError, isSignedByStripe, type StripeFetch, type StripeInvoice, type StripeList, type StripeParams, type StripePrice, type StripeSubscription } from './stripe.js';
import type { FlowRepository } from '../store.js';
import { withPlanLimits } from './limits.js';
import type { BillingRecord, BillingStore, SubscriptionState } from './store.js';

export * from './plans.js';
export * from './store.js';
export * from './limits.js';

export interface BillingEnv {
  /** Turns plans and payments on. Never commit it: `wrangler secret put STRIPE_SECRET_KEY`, or .env.local. */
  STRIPE_SECRET_KEY?: string;
  /** Signing secret of the webhook that sends events to `/v1/billing/webhook`. */
  STRIPE_WEBHOOK_SECRET?: string;
  /**
   * `automatic`: Stripe Tax adds tax where you're registered. `managed`: Stripe is the seller and
   * handles tax (Managed Payments). Anything else: no tax is added.
   */
  STRIPE_TAX?: string;
  /** Who people pay, shown in Studio's Billing settings. Leave empty to show nothing. */
  BILLING_SELLER?: string;
}

type TaxMode = 'none' | 'automatic' | 'managed';

/** While these last, the plan counts. Stripe retries a failed payment for a while (`past_due`). */
export const PAID_STATUSES: ReadonlySet<string> = new Set(['active', 'trialing', 'past_due']);
/** Nothing will be charged for these anymore, so a new subscription can start. */
const ENDED_STATUSES = new Set(['canceled', 'incomplete', 'incomplete_expired']);

export const isSubscribed = (record: BillingRecord | null): record is BillingRecord =>
  record?.status != null && !ENDED_STATUSES.has(record.status);

/** Marks the portal settings that `scripts/stripe-setup.ts` made. */
export const PORTAL_METADATA = 'kopees_portal';

const toIso = (seconds: number | null | undefined): string | null => (seconds ? new Date(seconds * 1000).toISOString() : null);

function stateOf(sub: StripeSubscription | undefined): SubscriptionState {
  const item = sub?.items.data[0];
  if (!sub || !item) return { subscriptionId: null, plan: null, interval: null, status: null, periodEnd: null, endsAt: null };
  const plan = item.price.metadata[PLAN_METADATA];
  // Better to fail and be retried than to take a paid plan away.
  if (!isPaidPlan(plan)) throw new Error(`Stripe price ${item.price.id} has no "${PLAN_METADATA}" metadata`);
  const interval = item.price.recurring?.interval;
  return {
    subscriptionId: sub.id,
    plan,
    interval: isInterval(interval) ? interval : null,
    status: sub.status,
    periodEnd: toIso(item.current_period_end),
    endsAt: toIso(sub.cancel_at ?? (sub.cancel_at_period_end ? item.current_period_end : null)),
  };
}

/** The subscription that counts: a paid one, else one that isn't over, else the latest. */
function currentSubscription(subs: StripeSubscription[]): StripeSubscription | undefined {
  const rank = (s: StripeSubscription) => (PAID_STATUSES.has(s.status) ? 2 : ENDED_STATUSES.has(s.status) ? 0 : 1);
  return [...subs].sort((a, b) => rank(b) - rank(a) || b.created - a.created)[0];
}

/** Money that came in, from Stripe. */
export interface Payment {
  id: string;
  customerId: string;
  at: string;
  /** Without tax, in the currency's smallest unit. */
  amount: number;
  currency: string;
  subscriptionId: string | null;
  /** The end of the period it paid for, or null if it wasn't for a whole period, such as an upgrade halfway. */
  coversUntil: string | null;
}

const WHOLE_PERIOD = new Set(['subscription_create', 'subscription_cycle']);
const PAYMENT_PAGES = 5;

/** Null when no money came in, such as with a promo code for 100%. */
function paymentOf(invoice: StripeInvoice): Payment | null {
  if (!invoice.customer || invoice.amount_paid <= 0) return null;
  const whole = invoice.billing_reason !== null && WHOLE_PERIOD.has(invoice.billing_reason) && invoice.lines.data.length > 0;
  return {
    id: invoice.id,
    customerId: invoice.customer,
    at: toIso(invoice.status_transitions.paid_at ?? invoice.created)!,
    amount: Math.min(invoice.amount_paid, invoice.total_excluding_tax ?? invoice.amount_paid),
    currency: invoice.currency,
    subscriptionId: invoice.parent?.subscription_details?.subscription ?? null,
    coversUntil: whole ? toIso(Math.max(...invoice.lines.data.map((l) => l.period.end))) : null,
  };
}

export class Billing {
  private portalId: Promise<string | undefined> | null = null;

  constructor(
    private readonly stripe: StripeClient,
    readonly store: BillingStore,
    private readonly settings: { webhookSecret?: string; tax: TaxMode; seller: string | null },
  ) {}

  get testMode(): boolean {
    return this.stripe.testMode;
  }

  get seller(): string | null {
    return this.settings.seller;
  }

  /** Stripe sells the plans itself (Managed Payments): it adds tax and can charge in local money. */
  get soldByStripe(): boolean {
    return this.settings.tax === 'managed';
  }

  /** The workspace's plan, or null for the server's own workspace, which has none. The bigger of what it pays for and what it was given. */
  async planOf(workspaceId: string): Promise<PlanId | null> {
    if (workspaceId === DEFAULT_WORKSPACE_ID) return null;
    const [record, grant] = await Promise.all([this.store.get(workspaceId), this.store.grantOf(workspaceId)]);
    const paid = record?.plan && record.status && PAID_STATUSES.has(record.status) ? record.plan : 'free';
    const rank = (id: PlanId) => PLANS.findIndex((p) => p.id === id);
    return grant && rank(grant.plan) > rank(paid) ? grant.plan : paid;
  }

  async limitsOf(workspaceId: string): Promise<PlanLimits | null> {
    const plan = await this.planOf(workspaceId);
    return plan && planById(plan).limits;
  }

  /** The workspace's flows, held to its plan (see limits.ts). */
  limited<T extends FlowRepository>(workspaceId: string, repo: T): T {
    return withPlanLimits(repo, () => this.limitsOf(workspaceId));
  }

  /** Reads the customer's subscriptions from Stripe and saves the one that counts. */
  async sync(customerId: string): Promise<void> {
    const askedAt = Date.now();
    const subs = await this.stripe.get<StripeList<StripeSubscription>>('subscriptions', { customer: customerId, status: 'all', limit: 100 });
    await this.store.save(customerId, stateOf(currentSubscription(subs.data)), askedAt);
  }

  async refresh(workspaceId: string): Promise<BillingRecord | null> {
    const record = await this.store.get(workspaceId);
    if (!record) return null;
    await this.sync(record.customerId);
    return this.store.get(workspaceId);
  }

  /** Payments since a time, newest first. `more` when there are too many to read at once. */
  async payments(since: Date): Promise<{ payments: Payment[]; more: boolean }> {
    const payments: Payment[] = [];
    let after: string | undefined;
    for (let page = 0; page < PAYMENT_PAGES; page++) {
      const { data, has_more } = await this.stripe.get<StripeList<StripeInvoice>>('invoices', {
        status: 'paid',
        created: { gte: Math.floor(since.getTime() / 1000) },
        limit: 100,
        starting_after: after,
      });
      payments.push(...data.map(paymentOf).filter((p) => p !== null));
      after = data.at(-1)?.id;
      if (!has_more || !after) return { payments, more: false };
    }
    return { payments, more: true };
  }

  /** One payment, or null when Stripe doesn't know it or it wasn't paid. */
  async payment(id: string): Promise<Payment | null> {
    try {
      return paymentOf(await this.stripe.get<StripeInvoice>(`invoices/${encodeURIComponent(id)}`));
    } catch (err) {
      if (err instanceof StripeError && err.status === 404) return null;
      throw err;
    }
  }

  /** The address of a payment page, or `subscribed` when the workspace already pays for a plan. */
  async checkout(workspaceId: string, plan: PaidPlanId, interval: Interval, billingPage: string): Promise<{ url: string } | 'subscribed'> {
    if (isSubscribed(await this.refresh(workspaceId))) return 'subscribed';
    const customer = await this.customerOf(workspaceId);

    const key = lookupKey(plan, interval);
    const prices = await this.stripe.get<StripeList<StripePrice>>('prices', { lookup_keys: [key], active: true });
    const price = prices.data[0];
    if (!price) throw new Error(`Stripe has no price with the lookup key "${key}". Run npm run stripe:setup.`);

    // Only one payment page can be open, so nobody pays twice from two tabs.
    const open = await this.stripe.get<StripeList<{ id: string }>>('checkout/sessions', { customer, status: 'open', limit: 100 });
    await Promise.all(open.data.map((s) => this.stripe.post(`checkout/sessions/${s.id}/expire`)));

    // Without this, Stripe shows a price in the visitor's own money, with a conversion fee in it.
    const inDollars = { adaptive_pricing: { enabled: false } };
    const tax: Record<TaxMode, StripeParams> = {
      none: inDollars,
      automatic: {
        ...inDollars,
        automatic_tax: { enabled: true },
        tax_id_collection: { enabled: true },
        // Tax needs the address people type, and a tax id needs a name.
        customer_update: { address: 'auto', name: 'auto' },
      },
      // Managed Payments always converts, and refuses the setting above.
      managed: { managed_payments: { enabled: true } },
    };
    const session = await this.stripe.post<{ url: string }>('checkout/sessions', {
      mode: 'subscription',
      customer,
      line_items: [{ price: price.id, quantity: 1 }],
      success_url: billingPage,
      cancel_url: billingPage,
      allow_promotion_codes: true,
      ...tax[this.settings.tax],
    });
    return { url: session.url };
  }

  /** The address of Stripe's page to change or cancel the plan, or null without a customer. */
  async portal(workspaceId: string, returnUrl: string): Promise<{ url: string } | null> {
    const record = await this.store.get(workspaceId);
    if (!record) return null;
    this.portalId ??= this.findPortal();
    const configuration = await this.portalId.catch((err: unknown) => {
      this.portalId = null;
      throw err;
    });
    const session = await this.stripe.post<{ url: string }>('billing_portal/sessions', { customer: record.customerId, return_url: returnUrl, configuration });
    return { url: session.url };
  }

  /** Handles a request to the webhook. False when Stripe didn't sign it. */
  async receive(body: string, signature: string | undefined): Promise<boolean> {
    const secret = this.settings.webhookSecret;
    if (!secret || !(await isSignedByStripe(body, signature, secret))) return false;
    const event = JSON.parse(body) as { type: string; data: { object: { customer?: unknown } } };
    if (!event.type.startsWith('customer.subscription.') && event.type !== 'checkout.session.completed') return true;
    const { customer } = event.data.object;
    // Customers of something else in the same Stripe account, or of an erased workspace.
    if (typeof customer !== 'string' || !(await this.store.byCustomer(customer))) return true;
    await this.sync(customer);
    return true;
  }

  private async customerOf(workspaceId: string): Promise<string> {
    const known = await this.store.get(workspaceId);
    if (known) return known.customerId;
    // The key makes two requests at the same time get the same customer.
    const created = await this.stripe.post<{ id: string }>('customers', { metadata: { workspace_id: workspaceId } }, `kopees-customer-${workspaceId}`);
    await this.store.addCustomer(workspaceId, created.id);
    return (await this.store.get(workspaceId))!.customerId;
  }

  /** The portal settings from `scripts/stripe-setup.ts`, else the account's default ones. */
  private async findPortal(): Promise<string | undefined> {
    const all = await this.stripe.get<StripeList<{ id: string; metadata: Record<string, string> }>>('billing_portal/configurations', { active: true, limit: 100 });
    return all.data.find((c) => c.metadata[PORTAL_METADATA])?.id;
  }
}

/** Billing from the environment, or undefined (no plans, no limits) without STRIPE_SECRET_KEY. */
export function billingFromEnv(env: BillingEnv, store: BillingStore, fetchFn?: StripeFetch): Billing | undefined {
  const key = env.STRIPE_SECRET_KEY?.trim();
  if (!key) return undefined;
  const tax = env.STRIPE_TAX?.trim();
  return new Billing(new StripeClient(key, fetchFn), store, {
    webhookSecret: env.STRIPE_WEBHOOK_SECRET?.trim() || undefined,
    tax: tax === 'automatic' || tax === 'managed' ? tax : 'none',
    seller: env.BILLING_SELLER?.trim() || null,
  });
}
