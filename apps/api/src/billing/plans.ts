/**
 * What each plan costs and includes. The only place that says so: the API enforces it, Studio
 * gets it from `GET /v1/billing`, `stripeSetup.ts` creates the prices in Stripe from it,
 * and a test compares the pricing page with it.
 *
 * Plans exist only on a server with Stripe keys. Without them nothing here applies.
 */
export const PAID_PLANS = ['pro', 'team'] as const;
export type PaidPlanId = (typeof PAID_PLANS)[number];
export type PlanId = 'free' | PaidPlanId;

export const INTERVALS = ['month', 'year'] as const;
export type Interval = (typeof INTERVALS)[number];

/** `null` means no limit. */
export interface PlanLimits {
  /** People who see a flow, a month. */
  people: number | null;
  /** Replies of Studio's AI agent, a month. */
  aiReplies: number | null;
  /** Flows shown in apps at the same time. Drafts are never limited. */
  liveFlows: number | null;
  /** Campaigns running at the same time. */
  campaigns: number | null;
  /** Whether a campaign can be for some people only, instead of everyone. */
  audiences: boolean;
  /** How far back Studio shows analytics. */
  historyDays: number | null;
  members: number | null;
}

export interface Plan {
  id: PlanId;
  name: string;
  /** US dollars, before tax. */
  price: Record<Interval, number>;
  limits: PlanLimits;
}

export const PLANS: readonly Plan[] = [
  {
    id: 'free',
    name: 'Free',
    price: { month: 0, year: 0 },
    limits: { people: 5_000, aiReplies: 10, liveFlows: 2, campaigns: 1, audiences: false, historyDays: 30, members: 1 },
  },
  {
    id: 'pro',
    name: 'Pro',
    price: { month: 19, year: 190 },
    limits: { people: 50_000, aiReplies: 60, liveFlows: null, campaigns: null, audiences: true, historyDays: 365, members: 3 },
  },
  {
    id: 'team',
    name: 'Team',
    price: { month: 49, year: 490 },
    limits: { people: 250_000, aiReplies: 200, liveFlows: null, campaigns: null, audiences: true, historyDays: null, members: 15 },
  },
];

const size = (limit: PlanLimits[keyof PlanLimits]): number => (limit === null ? Infinity : Number(limit));

/** Whether a bigger plan has more of this than a workspace has now. */
export const canUpgrade = (limit: keyof PlanLimits, now: PlanLimits): boolean => PLANS.some((p) => size(p.limits[limit]) > size(now[limit]));

/** What to do about a limit, for messages. Empty when no plan has more. */
export const upgradeHint = (limit: keyof PlanLimits, now: PlanLimits): string =>
  canUpgrade(limit, now) ? ' An owner can choose a bigger plan in Settings → Billing.' : '';

export const planById = (id: PlanId): Plan => PLANS.find((p) => p.id === id)!;

export const isPaidPlan = (value: unknown): value is PaidPlanId => (PAID_PLANS as readonly unknown[]).includes(value);
export const isInterval = (value: unknown): value is Interval => (INTERVALS as readonly unknown[]).includes(value);

/** How the server finds the price to sell: the price in Stripe that has this lookup key now. */
export const lookupKey = (plan: PaidPlanId, interval: Interval): string => `kopees_${plan}_${interval}`;

/**
 * Metadata on every price that says which plan it buys. Lookup keys move to a new price when
 * the price changes, but people who already subscribed keep the old one.
 */
export const PLAN_METADATA = 'kopees_plan';
