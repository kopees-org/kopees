/**
 * Where Kopees Studio talks to the Edge API, and how it authenticates.
 *
 * Two modes:
 * - **key** (default): the workspace key, sent as X-API-Key. Self-hosting and local dev.
 * - **session**: signed in with GitHub, Google or an email code. The API's HttpOnly cookie rides along
 *   (`credentials: 'include'`) and X-Kopees-Workspace picks one of the user's workspaces.
 *   `AuthGate` switches to this mode when the server offers sign-in and the user signs in.
 *
 * - Local dev: VITE_API_URL is unset, so requests stay same-origin and the Vite dev
 *   server proxies /v1, /mcp and /health to http://localhost:8787 (no key required).
 * - Production (app.kopees.com): built with VITE_API_URL=https://api.kopees.com. Private
 *   routes need the workspace key, which the user enters once and is kept in localStorage.
 */
const env = (import.meta as { env?: Record<string, string | boolean | undefined> }).env ?? {};

const configuredBase = typeof env.VITE_API_URL === 'string' ? env.VITE_API_URL.trim() : '';

/** Prefix for fetch() calls: '' keeps them same-origin (dev proxy). */
export const API_BASE = configuredBase.replace(/\/+$/, '');

/** Absolute API URL shown to people (MCP setup snippets, SDK code, CLI args). */
export const PUBLIC_API_URL = API_BASE || 'http://localhost:8787';

export const MCP_HTTP_URL = `${PUBLIC_API_URL}/mcp`;

/** True when Studio points at a hosted API, which always requires the workspace key. */
export const API_REQUIRES_KEY = API_BASE !== '';

const KEY_STORAGE = 'kopees.workspaceKey';
const WORKSPACE_STORAGE = 'kopees.workspace';
const AUTH_MODE_STORAGE = 'kopees.authMode';

/** Fired on window when the session is gone (401 in session mode). AuthGate shows sign-in. */
export const SIGNED_OUT_EVENT = 'kopees:signed-out';

let sessionWorkspace: string | null = null;

/** The workspace this page works in, or null before sign-in. */
export function getOpenWorkspace(): string | null {
  return sessionWorkspace;
}

/**
 * Opens this workspace the next time Studio loads. This page keeps its own until then: people can
 * choose to stay when they have unsaved changes, and those must not be saved to another workspace.
 */
export function openWorkspaceNext(workspaceId: string): void {
  storage()?.setItem(WORKSPACE_STORAGE, workspaceId);
}

/** Session mode on, acting in `workspaceId`. */
export function enableSessionAuth(workspaceId: string): void {
  sessionWorkspace = workspaceId;
  storage()?.setItem(WORKSPACE_STORAGE, workspaceId);
}

/** The workspace last picked in this browser (session mode). */
export function getStoredWorkspace(): string | null {
  return storage()?.getItem(WORKSPACE_STORAGE) ?? null;
}

/** "Use a workspace key instead": remembered so self-hosters aren't asked to sign in again. */
export function prefersKeyAuth(): boolean {
  return storage()?.getItem(AUTH_MODE_STORAGE) === 'key';
}

export function setPrefersKeyAuth(value: boolean): void {
  const s = storage();
  if (!s) return;
  if (value) s.setItem(AUTH_MODE_STORAGE, 'key');
  else s.removeItem(AUTH_MODE_STORAGE);
}

/** Where a "Continue with GitHub/Google" button goes. Returns to the current Studio page. */
export function signInUrl(provider: string): string {
  const back = typeof window === 'undefined' ? '/' : `${window.location.pathname}${window.location.search}`;
  return apiUrl(`/v1/auth/${provider}/start?return=${encodeURIComponent(back)}`);
}

/** Where a workspace's data is stored. */
export type Region = 'eu' | 'us' | 'apac';

export interface SessionInfo {
  user: { id: string; email: string; name: string | null; avatarUrl: string | null };
  workspaces: Array<{ id: string; name: string; role: 'owner' | 'admin' | 'member'; onboarded?: boolean; region?: Region | null }>;
  /** The server sells plans, so Settings has a Billing page. */
  paidPlans?: boolean;
  /** This person can open the admin of the whole server. Only sent to them. */
  admin?: boolean;
}

export const APP_PLATFORMS = ['react-native', 'expo', 'ios', 'android', 'flutter', 'web'] as const;
export type AppPlatform = (typeof APP_PLATFORMS)[number];
export const USE_CASES = ['onboarding', 'feature-tour', 'survey', 'other'] as const;
export type UseCase = (typeof USE_CASES)[number];

export interface WorkspaceUpdateBody {
  name?: string;
  setup?: { appName: string; platforms: AppPlatform[]; useCase: UseCase | null };
  onboarded?: true;
  /** Only before setup is done. The workspace gets a new id. */
  region?: Region;
}

/** Renames a workspace or saves its first-run setup (signed-in owners and admins). */
export async function updateWorkspace(id: string, body: WorkspaceUpdateBody): Promise<{ ok: true; workspaceId?: string } | { ok: false; error: string }> {
  try {
    const res = await fetch(apiUrl(`/v1/auth/workspaces/${encodeURIComponent(id)}`), withTimeLimit({
      method: 'PATCH',
      credentials: 'include',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
    }));
    const data = (await res.json().catch(() => ({}))) as { error?: string; workspaceId?: string };
    if (res.ok) return { ok: true, workspaceId: data.workspaceId };
    return { ok: false, error: data.error ?? `Couldn't save (HTTP ${res.status})` };
  } catch {
    return { ok: false, error: "Couldn't reach the server. Check your connection and try again." };
  }
}

/** A person in the workspace (`GET /v1/auth/workspaces/:id/members`). */
export interface WorkspaceMember {
  userId: string;
  email: string;
  name: string | null;
  avatarUrl: string | null;
  role: 'owner' | 'admin' | 'member';
  joinedAt: string;
}

/** The signed-in user's workspace members, for the Share popover. */
export async function fetchMembers(
  workspaceId: string,
): Promise<{ ok: true; members: WorkspaceMember[] } | { ok: false; error: string }> {
  try {
    const res = await fetch(apiUrl(`/v1/auth/workspaces/${encodeURIComponent(workspaceId)}/members`), withTimeLimit({ credentials: 'include' }));
    if (res.ok) return { ok: true, members: ((await res.json()) as { members: WorkspaceMember[] }).members };
    const data = (await res.json().catch(() => ({}))) as { error?: string };
    return { ok: false, error: data.error ?? `Couldn't load the members (HTTP ${res.status})` };
  } catch {
    return { ok: false, error: "Couldn't reach the server. Check your connection and try again." };
  }
}

export type InviteRole = 'admin' | 'member';

/** An invite nobody has accepted yet (`GET /v1/auth/workspaces/:id/invites`). */
export interface PendingInvite {
  id: string;
  email: string;
  role: InviteRole;
  createdAt: string;
  expiresAt: string;
}

type ApiResult<T> = ({ ok: true } & T) | { ok: false; error: string; code?: string };

/** What a plan can run out of. `workspaces`: everyone can have one free workspace. */
export type PlanLimit = keyof Plan['limits'] | 'workspaces';

/** Opens the Upgrade dialog (UpgradeHost.tsx), if a bigger plan has more of this. */
export const PLAN_LIMIT_EVENT = 'kopees:plan-limit';
export function askToUpgrade(limit: PlanLimit): void {
  if (typeof window !== 'undefined') window.dispatchEvent(new CustomEvent<PlanLimit>(PLAN_LIMIT_EVENT, { detail: limit }));
}

/** Offers an upgrade when the server refused something because of the plan, whoever asked for it. */
function offerUpgrade(res: Response): Response {
  if (res.status === 403 || res.status === 429) {
    void res
      .clone()
      .json()
      .then((body: { planLimit?: PlanLimit } | null) => body?.planLimit && askToUpgrade(body.planLimit))
      .catch(() => {});
  }
  return res;
}

/** Calls a session route and turns every failure into a message to show. */
async function sessionRequest<T extends object>(method: string, path: string, fallback: string, body?: unknown): Promise<ApiResult<T>> {
  try {
    const res = offerUpgrade(await fetch(apiUrl(path), withTimeLimit({
      method,
      credentials: 'include',
      ...(body === undefined ? {} : { headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) }),
    })));
    const data = (await res.json().catch(() => ({}))) as T & { error?: string; code?: string };
    if (res.ok) return { ...data, ok: true };
    return { ok: false, error: data.error ?? `${fallback} (HTTP ${res.status})`, code: data.code };
  } catch {
    return { ok: false, error: "Couldn't reach the server. Check your connection and try again." };
  }
}

const invitesPath = (workspaceId: string) => `/v1/auth/workspaces/${encodeURIComponent(workspaceId)}/invites`;

export function fetchInvites(workspaceId: string) {
  return sessionRequest<{ invites: PendingInvite[] }>('GET', invitesPath(workspaceId), "Couldn't load the invites");
}

/** `link` is set when the server didn't email the invite, so the inviter passes it on. */
export function createInvite(workspaceId: string, email: string, role: InviteRole) {
  return sessionRequest<{ invite: PendingInvite; sent: boolean; link?: string }>(
    'POST',
    invitesPath(workspaceId),
    "Couldn't create the invite",
    { email, role },
  );
}

export function revokeInvite(workspaceId: string, inviteId: string) {
  return sessionRequest<object>('DELETE', `${invitesPath(workspaceId)}/${encodeURIComponent(inviteId)}`, "Couldn't revoke the invite");
}

/** Creates a workspace owned by the signed-in user. */
export function createWorkspace(name: string, region: Region | null) {
  return sessionRequest<{ workspace: SessionInfo['workspaces'][number] }>('POST', '/v1/auth/workspaces', "Couldn't create the workspace", {
    name,
    ...(region ? { region } : {}),
  });
}

interface NamedWorkspace {
  id: string;
  name: string;
}

/** What deleting the account would do, and which deleted workspaces can still be restored. */
export interface AccountDeletionPlan {
  /** Only this person is in them, so they go with the account. */
  deletes: NamedWorkspace[];
  /** Other people are in them, but no other owner. */
  needsOwner: NamedWorkspace[];
  restorable: Array<NamedWorkspace & { eraseAt: string }>;
}

export function fetchDeletionPlan() {
  return sessionRequest<AccountDeletionPlan>('GET', '/v1/auth/account', "Couldn't load your account");
}

/** Closes a workspace. Owners only; `confirm` is its name. It can be restored until `eraseAt`. */
export function deleteWorkspace(id: string, confirm: string) {
  return sessionRequest<{ eraseAt: string }>('DELETE', `/v1/auth/workspaces/${encodeURIComponent(id)}`, "Couldn't delete the workspace", { confirm });
}

export function restoreWorkspace(id: string) {
  return sessionRequest<object>('POST', `/v1/auth/workspaces/${encodeURIComponent(id)}/restore`, "Couldn't restore the workspace", {});
}

/** Deletes the signed-in person's account; `confirm` is their email. */
export function deleteAccount(confirm: string) {
  return sessionRequest<object>('DELETE', '/v1/auth/account', "Couldn't delete your account", { confirm });
}

/** Joins the invite's workspace as the signed-in user. */
export function acceptInvite(token: string) {
  return sessionRequest<{ workspaceId: string; workspaceName: string }>(
    'POST',
    '/v1/auth/invites/accept',
    "Couldn't accept the invite",
    { token },
  );
}

/** The ways to sign in that a server offers. */
export interface SignInWays {
  providers: string[];
  /** It can email a code. */
  email: boolean;
}

/** None when sign-in is off or the API is unreachable. */
export async function fetchSignInWays(): Promise<SignInWays> {
  try {
    const res = await fetch(apiUrl('/v1/auth/providers'), withTimeLimit({ credentials: 'include' }));
    const ways = res.ok ? ((await res.json()) as Partial<SignInWays>) : {};
    return { providers: ways.providers ?? [], email: ways.email ?? false };
  } catch {
    return { providers: [], email: false };
  }
}

/** Emails a sign-in code. It only works in this browser. */
export function sendSignInCode(email: string) {
  return sessionRequest<object>('POST', '/v1/auth/email/start', "Couldn't send the code", { email });
}

/** Signs in with the emailed code. */
export function verifySignInCode(code: string) {
  return sessionRequest<object>('POST', '/v1/auth/email/verify', "Couldn't sign you in", { code });
}

/** Regions this server can store a new workspace in ([] when it offers no choice). */
export async function fetchRegions(): Promise<Region[]> {
  try {
    const res = await fetch(apiUrl('/v1/auth/providers'), withTimeLimit({ credentials: 'include' }));
    return res.ok ? (((await res.json()) as { regions?: Region[] }).regions ?? []) : [];
  } catch {
    return [];
  }
}

/** The signed-in user, or null. */
export async function fetchSession(): Promise<SessionInfo | null> {
  try {
    const res = await fetch(apiUrl('/v1/auth/me'), withTimeLimit({ credentials: 'include' }));
    return res.ok ? ((await res.json()) as SessionInfo) : null;
  } catch {
    return null;
  }
}

export async function signOut(): Promise<void> {
  try {
    await fetch(apiUrl('/v1/auth/logout'), withTimeLimit({ method: 'POST', credentials: 'include' }));
  } finally {
    sessionWorkspace = null;
  }
}
const DEV_KEY = 'dev_studio_key';

function storage(): Storage | null {
  try {
    return typeof localStorage === 'undefined' ? null : localStorage;
  } catch {
    return null;
  }
}

export function getWorkspaceKey(): string {
  return storage()?.getItem(KEY_STORAGE) ?? (API_REQUIRES_KEY ? '' : DEV_KEY);
}

export function setWorkspaceKey(key: string | null): void {
  const s = storage();
  if (!s) return;
  if (key) s.setItem(KEY_STORAGE, key);
  else s.removeItem(KEY_STORAGE);
}

/** Asks for the workspace key (hosted API only). Returns '' if the user cancels. */
export function promptForWorkspaceKey(reason = 'Enter your Kopees workspace key to sync and publish:'): string {
  if (!API_REQUIRES_KEY || typeof window === 'undefined' || typeof window.prompt !== 'function') {
    return getWorkspaceKey();
  }
  const entered = window.prompt(reason)?.trim() ?? '';
  if (entered) setWorkspaceKey(entered);
  return entered;
}

/** Returns a key, asking once if a hosted API has none stored yet. */
export function ensureWorkspaceKey(): string {
  return getWorkspaceKey() || promptForWorkspaceKey();
}

export function apiUrl(path: string): string {
  return `${API_BASE}${path}`;
}

/** How long Studio waits for an answer. Long enough for a slow connection, short enough to say that something is wrong. */
const TIME_LIMIT_MS = 30_000;

/** Adds the time limit to a call that brings no signal of its own. It covers reading the answer too. */
export const withTimeLimit = (init: RequestInit = {}): RequestInit => (init.signal ? init : { ...init, signal: AbortSignal.timeout(TIME_LIMIT_MS) });

/** The server didn't answer in time, so a change may have been made or not. */
export const tookTooLong = (err: unknown): boolean => err instanceof Error && err.name === 'TimeoutError';

/**
 * fetch() against the Edge API with the workspace key attached. On 401 it asks for
 * the key again (once) and retries, so a wrong or rotated key can be corrected in place.
 */
export async function apiFetch(path: string, init: RequestInit = {}): Promise<Response> {
  if (sessionWorkspace) {
    const res = await fetch(apiUrl(path), {
      ...withTimeLimit(init),
      credentials: 'include',
      headers: { ...(init.headers as Record<string, string> | undefined), 'X-Kopees-Workspace': sessionWorkspace },
    });
    if (res.status === 401 && typeof window !== 'undefined') window.dispatchEvent(new Event(SIGNED_OUT_EVENT));
    return offerUpgrade(res);
  }

  const send = (key: string) =>
    fetch(apiUrl(path), {
      ...withTimeLimit(init),
      headers: { ...(init.headers as Record<string, string> | undefined), 'X-API-Key': key },
    });

  const res = offerUpgrade(await send(ensureWorkspaceKey()));
  if (res.status !== 401 || !API_REQUIRES_KEY) return res;

  setWorkspaceKey(null);
  const retryKey = promptForWorkspaceKey('That workspace key was rejected. Enter your Kopees workspace key:');
  return retryKey ? offerUpgrade(await send(retryKey)) : res;
}

/** SSE stream URL. EventSource cannot send headers, so the key goes in the query string. */
export function workspaceEventsUrl(draftId: string | null = null): string | null {
  const query = new URLSearchParams();
  if (draftId) query.set('draft', draftId);
  if (sessionWorkspace) {
    query.set('workspace', sessionWorkspace);
    return apiUrl(`/v1/workspace/events?${query}`);
  }
  const key = ensureWorkspaceKey();
  if (API_REQUIRES_KEY && !key) return null;
  if (API_REQUIRES_KEY) query.set('key', key);
  return apiUrl(`/v1/workspace/events${query.size > 0 ? `?${query}` : ''}`);
}

/** EventSource options: send the session cookie in session mode. */
export function eventSourceInit(): EventSourceInit {
  return sessionWorkspace ? { withCredentials: true } : {};
}

/** A plan the server sells (`PLANS` in apps/api/src/billing/plans.ts). `null` means no limit. */
export interface Plan {
  id: 'free' | 'pro' | 'team';
  name: string;
  price: Record<BillingInterval, number>;
  limits: {
    people: number | null;
    aiReplies: number | null;
    liveFlows: number | null;
    campaigns: number | null;
    audiences: boolean;
    historyDays: number | null;
    members: number | null;
  };
}
export type BillingInterval = 'month' | 'year';

/** `GET /v1/billing` for the open workspace. */
export interface BillingStatus {
  enabled: true;
  testMode: boolean;
  seller: string | null;
  /** Stripe is the seller. It adds tax and can charge in the buyer's own currency. */
  soldByStripe: boolean;
  plans: Plan[];
  /** Null when the workspace has no plan and no limits. */
  plan: Plan['id'] | null;
  subscription: {
    plan: 'pro' | 'team';
    interval: BillingInterval | null;
    /** Stripe's status, such as `active` or `past_due`. */
    status: string;
    periodEnd: string | null;
    endsAt: string | null;
  } | null;
  /** Until when it has this plan without paying, if the server's admin gave it one. */
  givenUntil?: string | null;
  canManage: boolean;
  hasInvoices: boolean;
  /** This calendar month (UTC), and what is live now. */
  usage: { people: number; aiReplies: number; liveFlows: number; campaigns: number };
  /** Over the plan's people for the second month in a row. Live flows keep working. */
  publishingPaused: boolean;
}

async function billingRequest<T extends object>(method: string, path: string, fallback: string, body?: unknown): Promise<ApiResult<T>> {
  try {
    const res = await apiFetch(`/v1/billing${path}`, {
      method,
      ...(body === undefined ? {} : { headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) }),
    });
    const data = (await res.json().catch(() => ({}))) as T & { error?: string; code?: string };
    if (res.ok) return { ...data, ok: true };
    return { ok: false, error: data.error ?? `${fallback} (HTTP ${res.status})`, code: data.code };
  } catch {
    return { ok: false, error: "Couldn't reach the server. Check your connection and try again." };
  }
}

export const fetchBilling = () => billingRequest<BillingStatus>('GET', '', "Couldn't load the plan");
/** Asks Stripe for the plan again, after someone was on its pages. */
export const refreshBilling = () => billingRequest<BillingStatus>('POST', '/refresh', "Couldn't load the plan");
/** The address of Stripe's payment page for a plan. */
export const startCheckout = (plan: Plan['id'], interval: BillingInterval) =>
  billingRequest<{ url: string }>('POST', '/checkout', "Couldn't open the payment page", { plan, interval });
/** The address of Stripe's page to change the plan or card, see invoices or cancel. */
export const openBillingPortal = () => billingRequest<{ url: string }>('POST', '/portal', "Couldn't open the billing page");

const memberPath = (workspaceId: string, userId: string) =>
  `/v1/auth/workspaces/${encodeURIComponent(workspaceId)}/members/${encodeURIComponent(userId)}`;

export function changeMemberRole(workspaceId: string, userId: string, role: WorkspaceMember['role']) {
  return sessionRequest<object>('PATCH', memberPath(workspaceId, userId), "Couldn't change the role", { role });
}

/** Removes someone from the workspace. With your own id, you leave it. */
export function removeMember(workspaceId: string, userId: string) {
  return sessionRequest<object>('DELETE', memberPath(workspaceId, userId), "Couldn't remove this person");
}

/** `pendingUntil`: when archived copies are gone too, or null when nothing is left already. */
export type DeletedPerson = { found: boolean; pendingUntil: string | null };

/** Deletes one app user's events, by the id the app gave them. Owners only; the totals stay. */
export async function deletePerson(userId: string): Promise<({ ok: true } & DeletedPerson) | { ok: false; error: string }> {
  const failed = "Couldn't delete this person's data. Try again.";
  try {
    const res = await apiFetch('/v1/studio/people', {
      method: 'DELETE',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ userId }),
    });
    const body = (await res.json().catch(() => null)) as (Partial<DeletedPerson> & { error?: string }) | null;
    if (!res.ok || !body) return { ok: false, error: body?.error ?? failed };
    return { ok: true, found: body.found === true, pendingUntil: body.pendingUntil ?? null };
  } catch {
    return { ok: false, error: failed };
  }
}

/** Deletes the workspace's raw events. Owners only; the totals stay. */
export async function deleteRawEvents(): Promise<{ ok: true } | { ok: false; error: string }> {
  const failed = "Couldn't delete the events. Try again.";
  try {
    const res = await apiFetch('/v1/studio/raw-events', { method: 'DELETE' });
    if (res.ok) return { ok: true };
    const body = (await res.json().catch(() => null)) as { error?: string } | null;
    return { ok: false, error: body?.error ?? failed };
  } catch {
    return { ok: false, error: failed };
  }
}
