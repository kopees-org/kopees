import { addDays, bucketsFor, type Bucket, type Range } from '../analytics';
import type { Region } from '../apiConfig';

/** What `/v1/admin/*` answers (apps/api/src/admin). */
export type PlanId = 'free' | 'pro' | 'team';
export interface DayCount {
  day: string;
  n: number;
}
export interface AiDay {
  day: string;
  replies: number;
  inputTokens: number;
  outputTokens: number;
  workspaces: number;
}
export interface Overview {
  days: Range;
  today: string;
  totals: { users: number; workspaces: number; connected: number; active: number };
  signUps: DayCount[];
  workspaces: DayCount[];
  ai: AiDay[];
  ways: Array<{ provider: string; n: number }>;
  revenue: { monthly: number; paying: number } | null;
  aiPaused: boolean;
}
export interface People {
  month: string;
  people: number;
  before: number;
  missing: number;
  workspaces: Array<{ id: string; name: string; plan: PlanId; people: number; before: number; limit: number | null }>;
  at: string;
}
export interface WorkspaceRow {
  id: string;
  name: string;
  region: Region | null;
  owner: string | null;
  members: number;
  createdAt: string;
  eraseAt: string | null;
  plan: PlanId;
  subscription: { plan: 'pro' | 'team'; interval: 'month' | 'year' | null; status: string; periodEnd: string | null; endsAt: string | null } | null;
  /** The payment for the period its subscription is in was marked as refunded. */
  refunded: boolean;
  grant: { plan: 'pro' | 'team'; until: string; note: string } | null;
  appSeenAt: string | null;
  activeAt: string | null;
  aiReplies: number;
}
export interface LogRow {
  at: string;
  actor: string;
  action: string;
  workspaceId: string;
  workspaceName: string;
  target: string | null;
}
export interface WorkspaceDetail extends WorkspaceRow {
  members: never;
  log: LogRow[];
  ai: DayCount[];
  keys: Array<{ id: string; kind: 'secret' | 'publishable'; prefix: string; name: string | null; createdAt: string; lastUsedAt: string | null; revokedAt: string | null }>;
  setup: { appName?: string; platforms?: string[]; useCase?: string | null } | null;
  customerId: string | null;
  paidPlans: boolean;
  stripeTest: boolean;
}
export interface Member {
  userId: string;
  email: string;
  name: string | null;
  role: string;
  joinedAt: string;
}
export interface UserRow {
  id: string;
  email: string;
  name: string | null;
  createdAt: string;
  providers: string[];
  workspaces: number;
  signedInAt: string | null;
  sessions: number;
}
export interface Revenue {
  enabled: boolean;
  testMode: boolean;
  monthly: number;
  paying: number;
  customers: Array<WorkspaceRow & { monthly: number }>;
}
export interface Payment {
  id: string;
  at: string;
  /** Without tax, in the currency's smallest unit. */
  amount: number;
  currency: string;
  workspace: { id: string; name: string };
  refund: { at: string; note: string } | null;
}
export interface Payments {
  /** Of the last 12 months, newest first. */
  payments: Payment[];
  more: boolean;
}
export interface Ai {
  days: Range;
  today: string;
  model: string | null;
  paused: boolean;
  daily: AiDay[];
  top: Array<{ id: string; name: string; replies: number; inputTokens: number; outputTokens: number }>;
}
export interface Health {
  codes: { sent: number; used: number; limit: number };
  invites: { sent: number; accepted: number };
  deleted: { waiting: number; overdue: number };
  migration: string | null;
  databaseMs: number;
  /** Null when it couldn't be read, absent when the server has no archive. */
  failedBatches?: number | null;
  setup: { signIn: string[]; email: boolean; aiModel: string | null; regions: string[]; payments: 'off' | 'test' | 'live' };
}

export const VIEWS = {
  overview: 'Overview',
  workspaces: 'Workspaces',
  people: 'People',
  revenue: 'Revenue',
  ai: 'AI agent',
  health: 'Health',
  log: 'Admin log',
} as const;
export type View = keyof typeof VIEWS;
export interface AdminRoute {
  view: View;
  /** The open workspace. */
  id?: string;
}

export function parseAdminRoute(search: string): AdminRoute {
  const params = new URLSearchParams(search);
  const view = (Object.keys(VIEWS) as View[]).find((v) => v === params.get('view')) ?? 'overview';
  const id = params.get('id');
  return view === 'workspaces' && id ? { view, id } : { view };
}

export const adminHref = ({ view, id }: AdminRoute): string =>
  `?page=admin${view === 'overview' ? '' : `&view=${view}`}${id ? `&id=${encodeURIComponent(id)}` : ''}`;

/** What each point of a chart adds up to, and the total of the same number of days before. */
export function overTime(rows: DayCount[], range: Range, today: string): { buckets: Bucket[]; values: number[]; total: number; before: number } {
  const buckets = bucketsFor(range, today);
  const between = (from: string, to: string) => rows.reduce((n, r) => (r.day >= from && r.day <= to ? n + r.n : n), 0);
  return {
    buckets,
    values: buckets.map((b) => between(b.from, b.to)),
    total: between(addDays(today, 1 - range), today),
    before: between(addDays(today, 1 - 2 * range), addDays(today, -range)),
  };
}

/** Turns how many were added into how many there were after each point, ending at `now`. */
export function runningTotal(added: number[], now: number): number[] {
  let after = 0;
  return added.map((_, i) => added[added.length - 1 - i]!).map((n) => {
    const total = now - after;
    after += n;
    return total;
  }).reverse();
}

const dollars = new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD', maximumFractionDigits: 0 });
/** A yearly plan counts as a twelfth a month, so the sum is rounded to whole dollars. */
export const formatDollars = (n: number): string => dollars.format(n);

/** Stripe counts these in hundredths, though they have none. */
const HUNDREDTHS = new Set(['isk', 'ugx']);
/** An amount from Stripe, which is in the currency's smallest unit. */
export function formatMoney(amount: number, currency: string): string {
  const format = new Intl.NumberFormat('en-US', { style: 'currency', currency });
  const digits = HUNDREDTHS.has(currency) ? 2 : (format.resolvedOptions().maximumFractionDigits ?? 2);
  return format.format(amount / 10 ** digits);
}

/** What came in and wasn't marked as refunded, for each currency. */
export function received(payments: Payment[]): string {
  const sums = new Map<string, number>();
  for (const p of payments) if (!p.refund) sums.set(p.currency, (sums.get(p.currency) ?? 0) + p.amount);
  return [...sums].map(([currency, sum]) => formatMoney(sum, currency)).join(' + ') || formatMoney(0, 'usd');
}
const compact = new Intl.NumberFormat('en-US', { notation: 'compact', maximumFractionDigits: 1 });
export const formatCompact = (n: number): string => compact.format(n);
export const formatDate = (iso: string, timeZone?: string): string => new Date(iso).toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric', timeZone });

const ACTIONS: Record<string, string> = {
  'user.signup': 'Signed up',
  'user.link_account': 'Added a way to sign in',
  'user.sign_out': 'Signed someone out everywhere',
  'workspace.create': 'Created the workspace',
  'workspace.region': 'Chose where data is stored',
  'workspace.update': 'Changed the workspace',
  'workspace.delete': 'Deleted the workspace',
  'workspace.restore': 'Restored the workspace',
  'member.role': 'Changed someone’s role',
  'member.remove': 'Removed someone',
  'flow.publish': 'Published a flow',
  'flow.seed': 'Added the first flow',
  'flow.traffic': 'Changed traffic shares',
  'flow.campaigns': 'Changed a campaign',
  'invite.create': 'Invited someone',
  'invite.accept': 'Accepted an invite',
  'invite.revoke': 'Canceled an invite',
  'key.create': 'Created an API key',
  'key.revoke': 'Revoked an API key',
  'plan.grant': 'Gave a free plan',
  'plan.grant_end': 'Ended a free plan',
  'plan.sync': 'Checked the plan with Stripe',
  'payment.refunded': 'Marked a payment as refunded',
  'payment.not_refunded': 'Took back a refunded mark',
  'ai.pause': 'Paused the AI agent',
  'ai.resume': 'Turned the AI agent back on',
};
export const actionLabel = (action: string): string => ACTIONS[action] ?? action;

/** What needs a look now, most urgent first. */
export function problems(health: Health, overview: Pick<Overview, 'aiPaused'>, failedPayments: number): string[] {
  const { failedBatches, deleted, codes } = health;
  return [
    failedBatches === null && 'The archive of raw events couldn’t be read.',
    Boolean(failedBatches) && `${failedBatches === 1 ? '1 batch of events' : `${failedBatches} batches of events`} couldn’t be counted yet. The server tries again every hour.`,
    deleted.overdue > 0 && `${deleted.overdue === 1 ? '1 deleted workspace' : `${deleted.overdue} deleted workspaces`} should have been erased by now. Look at the log of the hourly job.`,
    codes.sent >= codes.limit * 0.8 && `${codes.sent} of ${codes.limit} sign-in codes were sent in the last 24 hours. After that, nobody can sign in by email.`,
    failedPayments > 0 && `${failedPayments === 1 ? '1 workspace has' : `${failedPayments} workspaces have`} a failed payment.`,
    overview.aiPaused && 'The AI agent is paused for everyone.',
  ].filter((p) => p !== false);
}

export const FAILED_PAYMENT = new Set(['past_due', 'unpaid', 'incomplete']);
