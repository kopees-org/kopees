/**
 * Sign-in with GitHub, Google or a code sent by email, and browser sessions.
 *
 * Flow: Studio sends the browser to `/v1/auth/:provider/start`, the provider sends it back to
 * `/v1/auth/:provider/callback`, and the API sets an HttpOnly session cookie and returns the
 * browser to Studio. A session acts like a secret key for the user's workspaces.
 *
 * - Only verified email addresses are accepted. The same verified email from GitHub, Google
 *   or an email code (emailSignIn.ts) signs in to the same user.
 * - The first sign-in creates the user's own workspace (owner).
 * - Session tokens are random (256 bits); only their SHA-256 hash is stored.
 * - The OAuth `state` lives in a short-lived HttpOnly cookie; Google also uses PKCE.
 *
 * Plain `fetch` and Web Crypto: runs on Node and in the Cloudflare Worker.
 */
import type { Context, Hono } from 'hono';
import { deleteCookie, getCookie, setCookie } from 'hono/cookie';
import {
  INVITE_DAILY_LIMIT,
  INVITE_DAY_MS,
  INVITE_TTL_MS,
  inviteEmail,
  inviteLink,
  parseInvite,
  type AcceptInviteResult,
  type CreateInviteResult,
  type InviteAccessError,
  type InviteRecord,
  type NewInvite,
} from './invites.js';
import {
  CODES_PER_DAY,
  CODES_PER_DAY_TOTAL,
  CODES_PER_HOUR,
  CODE_ATTEMPTS,
  CODE_HOUR_MS,
  CODE_KEEP_MS,
  CODE_TTL_MS,
  codeEmail,
  inboxOf,
  parseCode,
  parseEmail,
  randomCode,
  type NewSignInCode,
  type SaveCodeResult,
  type UseCodeResult,
} from './emailSignIn.js';
import {
  ACCOUNT_ERASE_DELAY_MS,
  RESTORE_WINDOW_MS,
  type AccountDeletionPlan,
  type CloseWorkspaceResult,
  type DeleteAccountResult,
  type ErasableWorkspaces,
  type RestoreWorkspaceResult,
} from './erase.js';
import { hashKey, newId, randomString, timingSafeEqual } from './keys.js';
import { isRegion, regionOf, type Region } from './regions.js';
import type { Mailer } from './mailer.js';
import { isSubscribed, upgradeHint, type Billing } from './billing/index.js';
import { isAdmin } from './adminEmail.js';

export type OAuthProvider = 'github' | 'google';
export const OAUTH_PROVIDERS: readonly OAuthProvider[] = ['github', 'google'];

export interface OAuthClient {
  clientId: string;
  clientSecret: string;
}

/** Someone who just proved who they are. With an email code, `providerUserId` is the address. */
export interface OAuthProfile {
  provider: OAuthProvider | 'email';
  providerUserId: string;
  /** Verified email, lowercased. */
  email: string;
  name: string | null;
  avatarUrl: string | null;
}

export interface UserRecord {
  id: string;
  email: string;
  name: string | null;
  avatarUrl: string | null;
}

export interface MembershipRecord {
  workspaceId: string;
  workspaceName: string;
  role: 'owner' | 'admin' | 'member';
  /** False until the workspace's first-run setup is finished or skipped. */
  onboarded: boolean;
}

// ── First-run workspace setup ─────────────────────────────────────────────────

export const APP_PLATFORMS = ['react-native', 'expo', 'ios', 'android', 'flutter', 'web'] as const;
export type AppPlatform = (typeof APP_PLATFORMS)[number];
export const USE_CASES = ['onboarding', 'feature-tour', 'survey', 'other'] as const;
export type UseCase = (typeof USE_CASES)[number];

/** What the owner told us about their app during setup. */
export interface WorkspaceSetup {
  appName: string;
  platforms: AppPlatform[];
  useCase: UseCase | null;
}

export interface WorkspaceUpdate {
  name?: string;
  setup?: WorkspaceSetup;
  /** Where to store its data. Only until setup is done. */
  region?: Region;
  /** Marks first-run setup as done (finished or skipped). */
  onboarded?: boolean;
}

export type WorkspaceUpdateResult = 'ok' | 'forbidden' | 'not_found';

/** The workspace's new id, or why it can't move. `in_use`: setup is done, or it has keys, invites or other members. */
export type ChooseRegionResult = { workspaceId: string } | 'in_use' | 'forbidden' | 'not_found';

const MAX_NAME = 80;

const UNKNOWN_REGION = "This server doesn't offer that region";

/** How many workspaces one person can own. Each has its own data and AI agent allowance. */
export const OWNED_WORKSPACES_LIMIT = 20;

/** Validates a `PATCH /v1/auth/workspaces/:id` body; returns an error message when it's invalid. */
export function parseWorkspaceUpdate(body: unknown): WorkspaceUpdate | string {
  if (!body || typeof body !== 'object' || Array.isArray(body)) return 'Send a JSON object';
  const input = body as Record<string, unknown>;
  const update: WorkspaceUpdate = {};
  if (input.name !== undefined) {
    if (typeof input.name !== 'string' || !input.name.trim()) return 'name must be a non-empty string';
    update.name = input.name.trim().slice(0, MAX_NAME);
  }
  if (input.setup !== undefined) {
    const setup = input.setup as Record<string, unknown> | null;
    if (!setup || typeof setup !== 'object' || Array.isArray(setup)) return 'setup must be an object';
    const appName = typeof setup.appName === 'string' ? setup.appName.trim().slice(0, MAX_NAME) : '';
    const platforms = Array.isArray(setup.platforms) ? setup.platforms : [];
    if (!platforms.every((p): p is AppPlatform => (APP_PLATFORMS as readonly unknown[]).includes(p))) {
      return `platforms must be some of: ${APP_PLATFORMS.join(', ')}`;
    }
    const useCase = setup.useCase ?? null;
    if (useCase !== null && !(USE_CASES as readonly unknown[]).includes(useCase)) {
      return `useCase must be one of: ${USE_CASES.join(', ')}`;
    }
    update.setup = { appName, platforms: [...new Set(platforms)], useCase: useCase as UseCase | null };
  }
  if (input.region !== undefined) {
    if (!isRegion(input.region)) return UNKNOWN_REGION;
    update.region = input.region;
  }
  if (input.onboarded !== undefined) {
    if (input.onboarded !== true) return 'onboarded can only be set to true';
    update.onboarded = true;
  }
  if (Object.keys(update).length === 0) return 'Nothing to update';
  return update;
}

/** A person in a workspace, as the Share popover lists them. */
export interface MemberRecord {
  userId: string;
  email: string;
  name: string | null;
  avatarUrl: string | null;
  role: MembershipRecord['role'];
  /** ISO time the person joined the workspace. */
  joinedAt: string;
}

export type MemberChangeResult = 'ok' | 'not_found' | 'forbidden' | 'last_owner' | 'only_workspace';

/**
 * Whether someone may change a member's role, or remove them (`next` is null). Owners manage
 * everyone, admins everyone but owners, and anyone can leave. A workspace always keeps an owner.
 */
export function checkMemberChange(change: {
  actor: MembershipRecord['role'] | undefined;
  target: MembershipRecord['role'] | undefined;
  /** The person is changing themselves. */
  self: boolean;
  next: MembershipRecord['role'] | null;
  owners: number;
  /** How many workspaces the target belongs to. */
  workspaces: number;
}): MemberChangeResult {
  const { actor, target, self, next, owners, workspaces } = change;
  if (!actor) return 'not_found';
  const leaving = self && next === null;
  if (actor === 'member' && !leaving) return 'forbidden';
  if (!target) return 'not_found';
  if (actor === 'admin' && (target === 'owner' || next === 'owner')) return 'forbidden';
  if (target === 'owner' && next !== 'owner' && owners <= 1) return 'last_owner';
  // Studio needs a workspace to open.
  if (leaving && workspaces <= 1) return 'only_workspace';
  return 'ok';
}

/** Why someone may not delete a workspace, or null when they may. `workspaces`: how many they're in. */
export function checkCloseWorkspace(input: {
  workspaceId: string;
  role: MembershipRecord['role'];
  name: string;
  confirm: string;
  workspaces: number;
}): Exclude<CloseWorkspaceResult, object | 'not_found'> | null {
  if (input.role !== 'owner') return 'forbidden';
  // The server's own workspace: keyless requests and STUDIO_API_KEY use it.
  if (input.workspaceId === 'default') return 'protected';
  if (input.confirm.trim() !== input.name.trim()) return 'wrong_name';
  if (input.workspaces <= 1) return 'only_workspace';
  return null;
}

const ROLE_ORDER: Record<MembershipRecord['role'], number> = { owner: 0, admin: 1, member: 2 };

/** Owners first, then admins, then members; earliest joiners first within a role. */
export function sortMembers(members: MemberRecord[]): MemberRecord[] {
  return [...members].sort(
    (a, b) => ROLE_ORDER[a.role] - ROLE_ORDER[b.role] || a.joinedAt.localeCompare(b.joinedAt) || a.userId.localeCompare(b.userId),
  );
}

export interface SessionRecord {
  user: UserRecord;
  expiresAt: string;
  memberships: MembershipRecord[];
}

/**
 * Users, sign-in accounts, sessions and memberships. Implementations: InMemoryAuthStore
 * (dev and tests) and SqlAuthStore (SQLite on Node, Cloudflare D1 in production).
 */
export interface AuthStore extends ErasableWorkspaces {
  /** Finds or creates the user for a provider account; new users get their own workspace. */
  signIn(profile: OAuthProfile): Promise<{ user: UserRecord; created: boolean }>;
  createSession(userId: string, tokenHash: string, expiresAt: string): Promise<void>;
  /** Saves a code to be emailed, unless its inbox or the server had too many (emailSignIn.ts). */
  createSignInCode(code: NewSignInCode): Promise<SaveCodeResult>;
  /** Counts a try. The right code works once. */
  useSignInCode(idHash: string, codeHash: string): Promise<UseCodeResult>;
  /** Drops codes the limits no longer count. */
  deleteOldSignInCodes(): Promise<void>;
  /** Null when the session is unknown or expired. */
  getSession(tokenHash: string): Promise<SessionRecord | null>;
  deleteSession(tokenHash: string): Promise<void>;
  /** Creates a workspace owned by the user; `limit` when they already own `max` (at most `OWNED_WORKSPACES_LIMIT`). */
  createWorkspace(userId: string, name: string, region?: Region | null, max?: number): Promise<MembershipRecord | 'limit'>;
  /**
   * Gives a workspace that isn't set up yet a region. The first workspace is created at sign-in,
   * before anyone can choose. The region is in the id, so this replaces the empty workspace.
   */
  chooseRegion(userId: string, workspaceId: string, region: Region): Promise<ChooseRegionResult>;
  /** Renames a workspace or records its setup. Owners and admins only. */
  updateWorkspace(userId: string, workspaceId: string, update: WorkspaceUpdate): Promise<WorkspaceUpdateResult>;
  /** The workspace's members, for someone who belongs to it; `not_found` otherwise. */
  listMembers(userId: string, workspaceId: string): Promise<MemberRecord[] | 'not_found'>;
  /** Changes a member's role, or removes them when `role` is null. See `checkMemberChange`. */
  changeMember(userId: string, workspaceId: string, memberId: string, role: MembershipRecord['role'] | null): Promise<MemberChangeResult>;
  /** Invites an email address, replacing its pending invite if there is one. Owners and admins only. */
  createInvite(userId: string, workspaceId: string, invite: NewInvite): Promise<CreateInviteResult>;
  /** Pending invites, newest first. Owners and admins only. */
  listInvites(userId: string, workspaceId: string): Promise<InviteRecord[] | InviteAccessError>;
  /** Cancels a pending invite. Owners and admins only; `not_found` when it isn't pending. */
  revokeInvite(userId: string, workspaceId: string, inviteId: string): Promise<'ok' | InviteAccessError>;
  /**
   * Adds the user to the invite's workspace if their email matches. Works once; repeating it
   * is fine for the person who accepted, while they're still a member.
   */
  acceptInvite(userId: string, tokenHash: string): Promise<AcceptInviteResult>;
  /** Closes a workspace, to be erased after `RESTORE_WINDOW_MS`. Owners only; `confirm` is its name. */
  closeWorkspace(userId: string, workspaceId: string, confirm: string): Promise<CloseWorkspaceResult>;
  /** Reopens a closed workspace with everyone in it. For someone who owned it, until it's erased. */
  restoreWorkspace(userId: string, workspaceId: string): Promise<RestoreWorkspaceResult>;
  accountDeletionPlan(userId: string): Promise<AccountDeletionPlan>;
  /** Deletes a person, and closes the workspaces only they were in. `confirm` is their email. */
  deleteAccount(userId: string, confirm: string): Promise<DeleteAccountResult>;
}

export const SESSION_TTL_MS = 30 * 24 * 60 * 60_000;
const OAUTH_STATE_TTL_S = 10 * 60;

export function personalWorkspaceName(profile: Pick<OAuthProfile, 'name' | 'email'>): string {
  const who = profile.name?.trim() || profile.email.split('@')[0] || 'My';
  return `${who}'s workspace`.slice(0, 80);
}

// ── In-memory store ──────────────────────────────────────────────────────────

export class InMemoryAuthStore implements AuthStore {
  private users = new Map<string, UserRecord>();
  private accounts = new Map<string, string>(); // provider:id -> userId
  private sessions = new Map<string, { userId: string; expiresAt: string }>();
  private workspaces = new Map<
    string,
    { name: string; onboarded: boolean; setup: WorkspaceSetup | null; eraseAt?: string }
  >();
  private memberships: Array<{ userId: string; workspaceId: string; role: MembershipRecord['role']; joinedAt: string }> = [];
  private invites: Array<InviteRecord & { workspaceId: string; tokenHash: string; acceptedBy: string | null; revoked: boolean }> = [];

  private codes: Array<NewSignInCode & { attempts: number; createdAt: number; used: boolean }> = [];

  /** Members of closed workspaces, as `closed_memberships` in SQL. */
  private closed: typeof this.memberships = [];

  constructor(
    /** Called for every new workspace (wire it to the key store's workspaces). */
    private readonly newWorkspace: (name: string, region?: Region | null) => Promise<{ id: string; name: string }>,
    /** Called when a workspace closes or reopens, so its keys stop or start working. */
    private readonly setOpen: (workspaceId: string, open: boolean) => void = () => {},
  ) {}

  async signIn(profile: OAuthProfile): Promise<{ user: UserRecord; created: boolean }> {
    const accountKey = `${profile.provider}:${profile.providerUserId}`;
    const linkedId = this.accounts.get(accountKey);
    const existing =
      (linkedId ? this.users.get(linkedId) : undefined) ?? [...this.users.values()].find((u) => u.email === profile.email);
    if (existing) {
      this.accounts.set(accountKey, existing.id);
      return { user: existing, created: false };
    }
    const user: UserRecord = { id: newId('usr'), email: profile.email, name: profile.name, avatarUrl: profile.avatarUrl };
    this.users.set(user.id, user);
    this.accounts.set(accountKey, user.id);
    await this.addWorkspace(user.id, personalWorkspaceName(profile));
    return { user, created: true };
  }

  private async addWorkspace(userId: string, name: string, region?: Region | null): Promise<MembershipRecord> {
    const ws = await this.newWorkspace(name, region);
    this.workspaces.set(ws.id, { name: ws.name, onboarded: false, setup: null });
    this.memberships.push({ userId, workspaceId: ws.id, role: 'owner', joinedAt: new Date().toISOString() });
    return { workspaceId: ws.id, workspaceName: ws.name, role: 'owner', onboarded: false };
  }

  async chooseRegion(userId: string, workspaceId: string, region: Region): Promise<ChooseRegionResult> {
    const membership = this.memberships.find((m) => m.userId === userId && m.workspaceId === workspaceId);
    const current = this.workspaces.get(workspaceId);
    if (!membership || !current) return 'not_found';
    if (membership.role !== 'owner') return 'forbidden';
    const shared = this.memberships.some((m) => m.workspaceId === workspaceId && m.userId !== userId);
    if (current.onboarded || shared || this.invites.some((i) => i.workspaceId === workspaceId)) return 'in_use';
    const ws = await this.newWorkspace(current.name, region);
    this.workspaces.set(ws.id, current);
    this.workspaces.delete(workspaceId);
    membership.workspaceId = ws.id;
    return { workspaceId: ws.id };
  }

  async createWorkspace(userId: string, name: string, region?: Region | null, max = OWNED_WORKSPACES_LIMIT): Promise<MembershipRecord | 'limit'> {
    const owned = this.memberships.filter((m) => m.userId === userId && m.role === 'owner').length;
    return owned >= Math.min(max, OWNED_WORKSPACES_LIMIT) ? 'limit' : this.addWorkspace(userId, name, region);
  }

  async createSession(userId: string, tokenHash: string, expiresAt: string): Promise<void> {
    this.sessions.set(tokenHash, { userId, expiresAt });
  }

  async createSignInCode(code: NewSignInCode): Promise<SaveCodeResult> {
    await this.deleteOldSignInCodes();
    const now = Date.now();
    const inbox = this.codes.filter((c) => inboxOf(c.email) === inboxOf(code.email));
    const lastHour = inbox.filter((c) => c.createdAt > now - CODE_HOUR_MS);
    if (this.codes.length >= CODES_PER_DAY_TOTAL) return 'server_limit';
    if (lastHour.length >= CODES_PER_HOUR || inbox.length >= CODES_PER_DAY) return 'limit';
    this.codes.push({ ...code, attempts: 0, createdAt: now, used: false });
    return 'ok';
  }

  async useSignInCode(idHash: string, codeHash: string): Promise<UseCodeResult> {
    const code = this.codes.find((c) => c.idHash === idHash);
    if (!code || code.used || code.attempts >= CODE_ATTEMPTS || code.createdAt + CODE_TTL_MS <= Date.now()) return 'expired';
    code.attempts += 1;
    code.used = code.codeHash === codeHash;
    if (code.used) return { email: code.email };
    return code.attempts >= CODE_ATTEMPTS ? 'expired' : 'wrong';
  }

  async deleteOldSignInCodes(): Promise<void> {
    this.codes = this.codes.filter((c) => c.createdAt > Date.now() - CODE_KEEP_MS);
  }

  async getSession(tokenHash: string): Promise<SessionRecord | null> {
    const session = this.sessions.get(tokenHash);
    if (!session || Date.parse(session.expiresAt) <= Date.now()) return null;
    const user = this.users.get(session.userId);
    if (!user) return null;
    return {
      user,
      expiresAt: session.expiresAt,
      memberships: this.memberships
        .filter((m) => m.userId === user.id)
        .map(({ workspaceId, role }) => {
          const ws = this.workspaces.get(workspaceId);
          return { workspaceId, workspaceName: ws?.name ?? workspaceId, role, onboarded: ws?.onboarded ?? true };
        }),
    };
  }

  async deleteSession(tokenHash: string): Promise<void> {
    this.sessions.delete(tokenHash);
  }

  async updateWorkspace(userId: string, workspaceId: string, update: WorkspaceUpdate): Promise<WorkspaceUpdateResult> {
    const membership = this.memberships.find((m) => m.userId === userId && m.workspaceId === workspaceId);
    const ws = this.workspaces.get(workspaceId);
    if (!membership || !ws) return 'not_found';
    if (membership.role === 'member') return 'forbidden';
    if (update.name) ws.name = update.name;
    if (update.setup) ws.setup = update.setup;
    if (update.onboarded) ws.onboarded = true;
    return 'ok';
  }

  async listMembers(userId: string, workspaceId: string): Promise<MemberRecord[] | 'not_found'> {
    const inWorkspace = this.memberships.filter((m) => m.workspaceId === workspaceId);
    if (!inWorkspace.some((m) => m.userId === userId)) return 'not_found';
    const members: MemberRecord[] = [];
    for (const m of inWorkspace) {
      const user = this.users.get(m.userId);
      if (!user) continue;
      members.push({ userId: user.id, email: user.email, name: user.name, avatarUrl: user.avatarUrl, role: m.role, joinedAt: m.joinedAt });
    }
    return sortMembers(members);
  }

  async changeMember(
    userId: string,
    workspaceId: string,
    memberId: string,
    role: MembershipRecord['role'] | null,
  ): Promise<MemberChangeResult> {
    const inWorkspace = this.memberships.filter((m) => m.workspaceId === workspaceId);
    const target = inWorkspace.find((m) => m.userId === memberId);
    const result = checkMemberChange({
      actor: inWorkspace.find((m) => m.userId === userId)?.role,
      target: target?.role,
      self: userId === memberId,
      next: role,
      owners: inWorkspace.filter((m) => m.role === 'owner').length,
      workspaces: this.memberships.filter((m) => m.userId === memberId).length,
    });
    if (result !== 'ok' || !target) return result;
    if (role) target.role = role;
    else this.memberships = this.memberships.filter((m) => m !== target);
    return 'ok';
  }

  /** Null when the user may manage the workspace's invites. */
  private inviteAccess(userId: string, workspaceId: string): InviteAccessError | null {
    const membership = this.memberships.find((m) => m.userId === userId && m.workspaceId === workspaceId);
    if (!membership) return 'not_found';
    return membership.role === 'member' ? 'forbidden' : null;
  }

  private pendingInvites(workspaceId: string) {
    return this.invites.filter(
      (i) => i.workspaceId === workspaceId && !i.acceptedBy && !i.revoked && Date.parse(i.expiresAt) > Date.now(),
    );
  }

  async createInvite(userId: string, workspaceId: string, invite: NewInvite): Promise<CreateInviteResult> {
    const denied = this.inviteAccess(userId, workspaceId);
    if (denied) return denied;
    if (this.memberships.some((m) => m.workspaceId === workspaceId && this.users.get(m.userId)?.email === invite.email)) {
      return 'already_member';
    }
    const now = Date.now();
    const today = this.invites.filter((i) => i.workspaceId === workspaceId && Date.parse(i.createdAt) > now - INVITE_DAY_MS);
    if (today.length >= INVITE_DAILY_LIMIT) return 'limit';
    for (const old of this.pendingInvites(workspaceId)) if (old.email === invite.email) old.revoked = true;
    const record: InviteRecord = {
      id: newId('inv'),
      email: invite.email,
      role: invite.role,
      createdAt: new Date(now).toISOString(),
      expiresAt: new Date(now + INVITE_TTL_MS).toISOString(),
    };
    this.invites.push({ ...record, workspaceId, tokenHash: invite.tokenHash, acceptedBy: null, revoked: false });
    return record;
  }

  async listInvites(userId: string, workspaceId: string): Promise<InviteRecord[] | InviteAccessError> {
    return (
      this.inviteAccess(userId, workspaceId) ??
      this.pendingInvites(workspaceId)
        .map(({ id, email, role, createdAt, expiresAt }) => ({ id, email, role, createdAt, expiresAt }))
        .reverse()
    );
  }

  async revokeInvite(userId: string, workspaceId: string, inviteId: string): Promise<'ok' | InviteAccessError> {
    const denied = this.inviteAccess(userId, workspaceId);
    if (denied) return denied;
    const invite = this.pendingInvites(workspaceId).find((i) => i.id === inviteId);
    if (!invite) return 'not_found';
    invite.revoked = true;
    return 'ok';
  }

  async acceptInvite(userId: string, tokenHash: string): Promise<AcceptInviteResult> {
    const invite = this.invites.find((i) => i.tokenHash === tokenHash);
    const user = this.users.get(userId);
    if (!invite || !user || invite.revoked || this.workspaces.get(invite.workspaceId)?.eraseAt) return 'invalid';
    if (invite.email !== user.email) return 'wrong_email';
    const { workspaceId } = invite;
    const isMember = this.memberships.some((m) => m.userId === userId && m.workspaceId === workspaceId);
    const accepted = { workspaceId, workspaceName: this.workspaces.get(workspaceId)?.name ?? workspaceId };
    if (invite.acceptedBy) return invite.acceptedBy === userId && isMember ? accepted : 'invalid';
    if (Date.parse(invite.expiresAt) <= Date.now()) return 'expired';
    invite.acceptedBy = userId;
    if (!isMember) this.memberships.push({ userId, workspaceId, role: invite.role, joinedAt: new Date().toISOString() });
    return accepted;
  }

  private close(workspaceId: string, eraseAt: string): void {
    this.workspaces.get(workspaceId)!.eraseAt = eraseAt;
    this.closed.push(...this.memberships.filter((m) => m.workspaceId === workspaceId));
    this.memberships = this.memberships.filter((m) => m.workspaceId !== workspaceId);
    this.setOpen(workspaceId, false);
  }

  async closeWorkspace(userId: string, workspaceId: string, confirm: string): Promise<CloseWorkspaceResult> {
    const mine = this.memberships.filter((m) => m.userId === userId);
    const membership = mine.find((m) => m.workspaceId === workspaceId);
    const ws = this.workspaces.get(workspaceId);
    if (!membership || !ws) return 'not_found';
    const denied = checkCloseWorkspace({ workspaceId, role: membership.role, name: ws.name, confirm, workspaces: mine.length });
    if (denied) return denied;
    const eraseAt = new Date(Date.now() + RESTORE_WINDOW_MS).toISOString();
    this.close(workspaceId, eraseAt);
    return { eraseAt };
  }

  async restoreWorkspace(userId: string, workspaceId: string): Promise<RestoreWorkspaceResult> {
    const ws = this.workspaces.get(workspaceId);
    const owned = this.closed.some((m) => m.workspaceId === workspaceId && m.userId === userId && m.role === 'owner');
    if (!ws?.eraseAt || !owned || ws.eraseAt <= new Date().toISOString()) return 'not_found';
    if (this.memberships.filter((m) => m.userId === userId && m.role === 'owner').length >= OWNED_WORKSPACES_LIMIT) return 'limit';
    delete ws.eraseAt;
    this.memberships.push(...this.closed.filter((m) => m.workspaceId === workspaceId));
    this.closed = this.closed.filter((m) => m.workspaceId !== workspaceId);
    this.setOpen(workspaceId, true);
    return 'ok';
  }

  async accountDeletionPlan(userId: string): Promise<AccountDeletionPlan> {
    const named = (id: string) => ({ id, name: this.workspaces.get(id)?.name ?? id });
    const plan: AccountDeletionPlan = { deletes: [], needsOwner: [], restorable: [] };
    for (const { workspaceId, role } of this.memberships.filter((m) => m.userId === userId)) {
      const others = this.memberships.filter((m) => m.workspaceId === workspaceId && m.userId !== userId);
      if (others.length === 0 && workspaceId !== 'default') plan.deletes.push(named(workspaceId));
      else if (role === 'owner' && !others.some((m) => m.role === 'owner')) plan.needsOwner.push(named(workspaceId));
    }
    for (const { workspaceId } of this.closed.filter((m) => m.userId === userId && m.role === 'owner')) {
      const eraseAt = this.workspaces.get(workspaceId)?.eraseAt;
      if (eraseAt && eraseAt > new Date().toISOString()) plan.restorable.push({ ...named(workspaceId), eraseAt });
    }
    return plan;
  }

  async deleteAccount(userId: string, confirm: string): Promise<DeleteAccountResult> {
    const user = this.users.get(userId);
    if (!user) return 'not_found';
    if (confirm.trim().toLowerCase() !== user.email.toLowerCase()) return 'wrong_email';
    const { deletes, needsOwner } = await this.accountDeletionPlan(userId);
    if (needsOwner.length > 0) return { needsOwner };
    const eraseAt = new Date(Date.now() + ACCOUNT_ERASE_DELAY_MS).toISOString();
    for (const { id } of deletes) this.close(id, eraseAt);
    this.memberships = this.memberships.filter((m) => m.userId !== userId);
    this.closed = this.closed.filter((m) => m.userId !== userId);
    this.invites = this.invites.filter((i) => i.email !== user.email);
    this.codes = this.codes.filter((c) => c.email !== user.email);
    for (const [key, id] of this.accounts) if (id === userId) this.accounts.delete(key);
    for (const [hash, session] of this.sessions) if (session.userId === userId) this.sessions.delete(hash);
    this.users.delete(userId);
    return { closed: deletes.map((w) => w.id) };
  }

  async dueWorkspaces(now: string, limit: number): Promise<string[]> {
    return [...this.workspaces]
      .filter(([, ws]) => ws.eraseAt && ws.eraseAt <= now)
      .sort(([, a], [, b]) => a.eraseAt!.localeCompare(b.eraseAt!))
      .slice(0, limit)
      .map(([id]) => id);
  }

  async eraseWorkspace(workspaceId: string): Promise<void> {
    if (!this.workspaces.get(workspaceId)?.eraseAt) return;
    this.workspaces.delete(workspaceId);
    this.closed = this.closed.filter((m) => m.workspaceId !== workspaceId);
    this.invites = this.invites.filter((i) => i.workspaceId !== workspaceId);
  }

  /** Test helper: adds someone who already signed in to another workspace. */
  addMember(userId: string, workspaceId: string, role: MembershipRecord['role']): void {
    this.memberships.push({ userId, workspaceId, role, joinedAt: new Date().toISOString() });
  }

  /** Test helper: the stored setup. */
  setupOf(workspaceId: string): WorkspaceSetup | null {
    return this.workspaces.get(workspaceId)?.setup ?? null;
  }
}

// ── Session resolution (shared by the API and the Worker edge) ─────────────────

export type SessionCaller =
  | { status: 'ok'; userId: string; workspaceId: string; role: MembershipRecord['role'] }
  | { status: 'forbidden' }
  | { status: 'none' };

const SESSION_CACHE_TTL_MS = 30_000;
const SESSION_CACHE_MAX = 1_000;

/** Header Studio sends to pick one of the signed-in user's workspaces. */
export const WORKSPACE_SELECT_HEADER = 'X-Kopees-Workspace';

interface CachedSession {
  at: number;
  session: SessionRecord | null;
  /** True when the primary answered, so a miss is final until the entry expires. */
  fromPrimary: boolean;
}

/**
 * Turns a session cookie into a caller, with a short per-isolate cache.
 *
 * `store` may read from a database replica (Cloudflare D1 read replication). A replica can
 * lag a write by a moment, so a session or membership created just now might be missing
 * there. Pass `primary` and every miss is checked once more on the primary before the
 * caller is turned away. Hits are trusted: a replica that still has a session deleted a
 * moment ago at sign-out accepts it for at most that lag.
 */
export class SessionResolver {
  private cache = new Map<string, CachedSession>();

  constructor(
    private readonly store: AuthStore,
    private readonly primary?: AuthStore,
  ) {}

  async session(token: string): Promise<SessionRecord | null> {
    return (await this.lookup(token))?.session ?? null;
  }

  /** The workspace a session request acts on: the requested one if the user belongs to it, else their first. */
  async resolve(token: string, requestedWorkspace: string | undefined): Promise<SessionCaller> {
    const entry = await this.lookup(token);
    const caller = callerOf(entry?.session ?? null, requestedWorkspace);
    if (caller.status === 'ok' || !entry || entry.fromPrimary || !this.primary) return caller;
    const confirmed = await this.load(await hashKey(token), this.primary, true);
    return callerOf(confirmed.session, requestedWorkspace);
  }

  async forget(token: string): Promise<void> {
    this.cache.delete(await hashKey(token));
  }

  private async lookup(token: string): Promise<CachedSession | null> {
    if (!token) return null;
    const hash = await hashKey(token);
    const hit = this.cache.get(hash);
    const entry =
      hit && Date.now() - hit.at < SESSION_CACHE_TTL_MS ? hit : await this.load(hash, this.store, !this.primary);
    const live = entry.session && Date.parse(entry.session.expiresAt) > Date.now() ? entry.session : null;
    return { ...entry, session: live };
  }

  private async load(hash: string, store: AuthStore, fromPrimary: boolean): Promise<CachedSession> {
    const entry = { at: Date.now(), session: await store.getSession(hash), fromPrimary };
    if (this.cache.size >= SESSION_CACHE_MAX) this.cache.clear();
    this.cache.set(hash, entry);
    return entry;
  }
}

function callerOf(session: SessionRecord | null, requestedWorkspace: string | undefined): SessionCaller {
  if (!session) return { status: 'none' };
  const membership = requestedWorkspace
    ? session.memberships.find((m) => m.workspaceId === requestedWorkspace)
    : session.memberships[0];
  if (!membership) return { status: requestedWorkspace ? 'forbidden' : 'none' };
  return { status: 'ok', userId: session.user.id, workspaceId: membership.workspaceId, role: membership.role };
}

// ── Cookies ──────────────────────────────────────────────────────────────────

/** `__Host-` cookies are locked to this host, HTTPS and Path=/. Plain names on http://localhost. */
export function sessionCookieName(secure: boolean): string {
  return secure ? '__Host-kopees_session' : 'kopees_session';
}

function stateCookieName(secure: boolean): string {
  return secure ? '__Host-kopees_oauth' : 'kopees_oauth';
}

function codeCookieName(secure: boolean): string {
  return secure ? '__Host-kopees_code' : 'kopees_code';
}

export function readSessionCookie(c: Context): string {
  return getCookie(c, sessionCookieName(true)) ?? getCookie(c, sessionCookieName(false)) ?? '';
}

function isSecure(c: Context, baseUrl: string): boolean {
  return baseUrl.startsWith('https://') || new URL(c.req.url).protocol === 'https:';
}

// ── Providers ────────────────────────────────────────────────────────────────

type FetchLike = (input: string, init?: RequestInit) => Promise<Response>;

async function pkceChallenge(verifier: string): Promise<string> {
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(verifier));
  return btoa(String.fromCharCode(...new Uint8Array(digest)))
    .replace(/\+/g, '-')
    .replace(/\//g, '_')
    .replace(/=+$/, '');
}

function authorizeUrl(provider: OAuthProvider, client: OAuthClient, redirectUri: string, state: string, challenge: string): string {
  if (provider === 'github') {
    const params = new URLSearchParams({
      client_id: client.clientId,
      redirect_uri: redirectUri,
      scope: 'read:user user:email',
      state,
      allow_signup: 'true',
    });
    return `https://github.com/login/oauth/authorize?${params}`;
  }
  const params = new URLSearchParams({
    client_id: client.clientId,
    redirect_uri: redirectUri,
    response_type: 'code',
    scope: 'openid email profile',
    state,
    code_challenge: challenge,
    code_challenge_method: 'S256',
    prompt: 'select_account',
  });
  return `https://accounts.google.com/o/oauth2/v2/auth?${params}`;
}

class OAuthError extends Error {
  constructor(readonly code: string, message: string) {
    super(message);
  }
}

/** For each call to GitHub or Google. */
const PROVIDER_TIMEOUT_MS = 8000;

async function readJson<T>(res: Response, what: string): Promise<T> {
  if (!res.ok) throw new OAuthError('provider_error', `${what} failed with HTTP ${res.status}`);
  try {
    return (await res.json()) as T;
  } catch {
    // Cut off by the time limit, or not JSON.
    throw new OAuthError('provider_error', `${what} gave no usable answer`);
  }
}

async function fetchGitHubProfile(fetchFn: FetchLike, client: OAuthClient, code: string, redirectUri: string): Promise<OAuthProfile> {
  const token = await readJson<{ access_token?: string; error?: string }>(
    await fetchFn('https://github.com/login/oauth/access_token', {
      method: 'POST',
      headers: { Accept: 'application/json', 'Content-Type': 'application/json' },
      body: JSON.stringify({ client_id: client.clientId, client_secret: client.clientSecret, code, redirect_uri: redirectUri }),
    }),
    'GitHub token exchange',
  );
  if (!token.access_token) throw new OAuthError('provider_error', `GitHub token exchange failed: ${token.error ?? 'no token'}`);
  const headers = { Authorization: `Bearer ${token.access_token}`, Accept: 'application/vnd.github+json', 'User-Agent': 'kopees-api' };
  const user = await readJson<{ id: number; login: string; name: string | null; avatar_url: string | null }>(
    await fetchFn('https://api.github.com/user', { headers }),
    'GitHub profile',
  );
  const emails = await readJson<Array<{ email: string; primary: boolean; verified: boolean }>>(
    await fetchFn('https://api.github.com/user/emails', { headers }),
    'GitHub emails',
  );
  const email = emails.find((e) => e.primary && e.verified) ?? emails.find((e) => e.verified);
  if (!email) throw new OAuthError('email_unverified', 'Your GitHub account has no verified email address.');
  return {
    provider: 'github',
    providerUserId: String(user.id),
    email: email.email.toLowerCase(),
    name: user.name ?? user.login,
    avatarUrl: user.avatar_url,
  };
}

async function fetchGoogleProfile(
  fetchFn: FetchLike,
  client: OAuthClient,
  code: string,
  redirectUri: string,
  verifier: string,
): Promise<OAuthProfile> {
  const token = await readJson<{ access_token?: string }>(
    await fetchFn('https://oauth2.googleapis.com/token', {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({
        code,
        client_id: client.clientId,
        client_secret: client.clientSecret,
        redirect_uri: redirectUri,
        grant_type: 'authorization_code',
        code_verifier: verifier,
      }).toString(),
    }),
    'Google token exchange',
  );
  if (!token.access_token) throw new OAuthError('provider_error', 'Google token exchange returned no token');
  // Read straight from Google over TLS with the token we just received: no JWT parsing needed.
  const info = await readJson<{ sub: string; email?: string; email_verified?: boolean; name?: string; picture?: string }>(
    await fetchFn('https://openidconnect.googleapis.com/v1/userinfo', {
      headers: { Authorization: `Bearer ${token.access_token}` },
    }),
    'Google profile',
  );
  if (!info.email || info.email_verified !== true) {
    throw new OAuthError('email_unverified', 'Your Google account has no verified email address.');
  }
  return {
    provider: 'google',
    providerUserId: info.sub,
    email: info.email.toLowerCase(),
    name: info.name ?? null,
    avatarUrl: info.picture ?? null,
  };
}

// ── Routes ───────────────────────────────────────────────────────────────────

export interface AuthOptions {
  store: AuthStore;
  providers: Partial<Record<OAuthProvider, OAuthClient>>;
  /** Public origin of this API as browsers reach it (redirect URIs). Defaults to the request's origin. */
  baseUrl?: string;
  /** Studio's origin: where users land after signing in. Defaults to the request's origin. */
  studioUrl?: string;
  /** Regions a new workspace can be stored in. None unless the server is set up for them. */
  regions?: readonly Region[];
  /** Called when workspaces close, to drop their keys from caches. */
  onWorkspacesClosed?: (workspaceIds: string[]) => Promise<void>;
  /** Sends sign-in codes and invites. Without one there's no sign-in by email, and invites are links to share. */
  mailer?: Mailer;
  /** Paid plans, which limit members and free workspaces. Without them there are no such limits. */
  billing?: Billing;
  /** Who may open the server's admin (admin/index.ts), so Studio can show the way there. */
  adminEmail?: string | null;
  /** For tests. */
  fetch?: FetchLike;
  /** For tests. */
  providerTimeoutMs?: number;
}

/** Turns `?return=` into a safe path on Studio (no open redirects). */
function safeReturnPath(value: string | undefined): string {
  if (!value || !value.startsWith('/') || value.startsWith('//') || value.includes('\\')) return '/';
  return value.slice(0, 500);
}

interface OAuthState {
  state: string;
  verifier: string;
  provider: OAuthProvider;
  returnTo: string;
}

function encodeState(value: OAuthState): string {
  return btoa(JSON.stringify(value)).replace(/=+$/, '');
}

function decodeState(raw: string | undefined): OAuthState | null {
  if (!raw) return null;
  try {
    const parsed = JSON.parse(atob(raw)) as Partial<OAuthState>;
    if (typeof parsed.state !== 'string' || typeof parsed.verifier !== 'string' || typeof parsed.returnTo !== 'string') return null;
    if (parsed.provider !== 'github' && parsed.provider !== 'google') return null;
    return parsed as OAuthState;
  } catch {
    return null;
  }
}

export function isAuthRoute(path: string): boolean {
  return path.startsWith('/v1/auth/');
}

/**
 * Registers `/v1/auth/*`:
 * - `GET  /v1/auth/providers`           configured providers, and whether sign-in by email is on
 * - `POST /v1/auth/email/start`         email a sign-in code (`{ email }`)
 * - `POST /v1/auth/email/verify`        sign in with it (`{ code }`), in the same browser
 * - `GET  /v1/auth/:provider/start`     redirect to GitHub or Google (`?return=/path` on Studio)
 * - `GET  /v1/auth/:provider/callback`  finish sign-in, set the session cookie, back to Studio
 * - `GET  /v1/auth/me`                  the signed-in user and their workspaces (401 if none)
 * - `POST /v1/auth/logout`              end the session
 * - `POST /v1/auth/workspaces`          create another workspace, owned by the signed-in person
 * - `PATCH /v1/auth/workspaces/:id`     rename a workspace or save its first-run setup
 * - `GET  /v1/auth/workspaces/:id/members`            who is in a workspace
 * - `GET, POST /v1/auth/workspaces/:id/invites`       list pending invites, or invite someone
 * - `DELETE /v1/auth/workspaces/:id/invites/:invite`  revoke a pending invite
 * - `POST /v1/auth/invites/accept`      join a workspace with an invite token
 * - `DELETE /v1/auth/workspaces/:id`    delete a workspace (`{ confirm: <its name> }`)
 * - `POST /v1/auth/workspaces/:id/restore`  restore one before it's erased
 * - `GET  /v1/auth/account`             what deleting the account would do, and restorable workspaces
 * - `DELETE /v1/auth/account`           delete the account (`{ confirm: <its email> }`)
 */
export function registerAuthRoutes(app: Hono<any>, options: AuthOptions, sessions: SessionResolver): void {
  const ask: FetchLike = options.fetch ?? ((input, init) => fetch(input, init));
  /** Asks GitHub or Google. Someone is waiting to be signed in, so no answer in time is a failed sign-in. */
  const fetchFn: FetchLike = async (input, init) => {
    try {
      return await ask(input, { ...init, signal: AbortSignal.timeout(options.providerTimeoutMs ?? PROVIDER_TIMEOUT_MS) });
    } catch (err) {
      throw new OAuthError('provider_error', `no answer (${err instanceof Error ? err.name : 'unknown error'})`);
    }
  };
  const enabled = OAUTH_PROVIDERS.filter((p) => options.providers[p]);
  const base = (c: Context) => (options.baseUrl ?? new URL(c.req.url).origin).replace(/\/+$/, '');
  const studio = (c: Context) => (options.studioUrl ?? new URL(c.req.url).origin).replace(/\/+$/, '');

  /** Cookies ride along on cross-site requests, so writes must come from Studio itself. */
  const crossSite = (c: Context): boolean => {
    const origin = c.req.header('Origin');
    return !origin || (origin !== studio(c) && origin !== new URL(c.req.url).origin);
  };
  const inviteDenied = (c: Context, reason: InviteAccessError) =>
    reason === 'not_found'
      ? c.json({ error: 'Workspace not found' }, 404)
      : c.json({ error: 'Only owners and admins can manage invites' }, 403);

  const { billing } = options;
  /** Someone's workspaces that still have a paid plan running. They'd go on paying for a deleted one. */
  const stillPaying = async (workspaceIds: string[]): Promise<string[]> => {
    if (!billing) return [];
    const records = await Promise.all(workspaceIds.map((id) => billing.store.get(id)));
    return records.filter((r) => isSubscribed(r) && !r.endsAt).map((r) => r!.workspaceId);
  };

  const regions = options.regions ?? [];
  const offered = (region: unknown): region is Region => (regions as readonly unknown[]).includes(region);
  app.get('/v1/auth/providers', (c) => c.json({ providers: enabled, email: Boolean(options.mailer), regions }));

  const startSession = async (c: Context, userId: string) => {
    const secure = isSecure(c, base(c));
    const token = randomString(43); // ≈ 256 bits
    await options.store.createSession(userId, await hashKey(token), new Date(Date.now() + SESSION_TTL_MS).toISOString());
    setCookie(c, sessionCookieName(secure), token, {
      httpOnly: true,
      secure,
      sameSite: 'Lax',
      path: '/',
      maxAge: SESSION_TTL_MS / 1000,
    });
  };

  // Nothing here looks at whether the address has an account, so the answer can't give it away.
  app.post('/v1/auth/email/start', async (c) => {
    if (!options.mailer) return c.json({ error: "Sign-in by email isn't configured on this server" }, 404);
    if (crossSite(c)) return c.json({ error: 'Cross-site request blocked' }, 403);
    const email = parseEmail(await c.req.json().catch(() => null));
    if (!email) return c.json({ error: 'Enter a valid email address' }, 400);

    const token = randomString(43); // ≈ 256 bits
    const code = randomCode();
    const saved = await options.store.createSignInCode({ email, idHash: await hashKey(token), codeHash: await hashKey(`${token}:${code}`) });
    if (saved === 'limit') {
      return c.json({ code: 'too_many_codes', error: 'Too many codes were requested. Use the last one we sent, or try again in an hour.' }, 429);
    }
    if (saved === 'server_limit') {
      console.error(`[kopees] ${CODES_PER_DAY_TOTAL} sign-in codes were sent in a day, so no more go out for now`);
      return c.json({ code: 'not_sent', error: "We can't send codes right now. Please sign in another way, or try again later." }, 503);
    }
    try {
      await options.mailer.send(codeEmail(email, code, studio(c)));
    } catch (err) {
      // Log the provider's code only: its message can contain the address.
      console.error(`[kopees] sign-in email failed: ${(err as { code?: string } | null)?.code ?? 'unknown error'}`);
      return c.json({ code: 'not_sent', error: "We couldn't send an email to that address. Check it, or sign in another way." }, 502);
    }
    const secure = isSecure(c, base(c));
    setCookie(c, codeCookieName(secure), token, { httpOnly: true, secure, sameSite: 'Lax', path: '/', maxAge: CODE_TTL_MS / 1000 });
    return c.json({ sent: true });
  });

  app.post('/v1/auth/email/verify', async (c) => {
    if (!options.mailer) return c.json({ error: "Sign-in by email isn't configured on this server" }, 404);
    if (crossSite(c)) return c.json({ error: 'Cross-site request blocked' }, 403);
    const code = parseCode(await c.req.json().catch(() => null));
    if (!code) return c.json({ code: 'wrong_code', error: 'Enter the 6 digits from the email' }, 400);

    const secure = isSecure(c, base(c));
    const token = getCookie(c, codeCookieName(secure));
    const result = token ? await options.store.useSignInCode(await hashKey(token), await hashKey(`${token}:${code}`)) : 'expired';
    if (result === 'wrong') return c.json({ code: 'wrong_code', error: "That code isn't right. Use the one from the newest email." }, 400);
    deleteCookie(c, codeCookieName(secure), { path: '/', secure });
    if (result === 'expired') return c.json({ code: 'expired_code', error: 'That code no longer works. Ask for a new one.' }, 410);
    const { email } = result;
    const { user } = await options.store.signIn({ provider: 'email', providerUserId: email, email, name: null, avatarUrl: null });
    await startSession(c, user.id);
    return c.json({ signedIn: true });
  });

  app.get('/v1/auth/:provider/start', async (c) => {
    const provider = c.req.param('provider') as OAuthProvider;
    const client = options.providers[provider];
    if (!client) return c.json({ error: `Sign-in with ${provider} isn't configured on this server` }, 404);

    const secure = isSecure(c, base(c));
    const state = randomString(32);
    const verifier = randomString(64);
    setCookie(c, stateCookieName(secure), encodeState({ state, verifier, provider, returnTo: safeReturnPath(c.req.query('return')) }), {
      httpOnly: true,
      secure,
      sameSite: 'Lax',
      path: '/',
      maxAge: OAUTH_STATE_TTL_S,
    });
    const redirectUri = `${base(c)}/v1/auth/${provider}/callback`;
    return c.redirect(authorizeUrl(provider, client, redirectUri, state, await pkceChallenge(verifier)), 302);
  });

  app.get('/v1/auth/:provider/callback', async (c) => {
    const provider = c.req.param('provider') as OAuthProvider;
    const client = options.providers[provider];
    if (!client) return c.json({ error: `Sign-in with ${provider} isn't configured on this server` }, 404);

    const secure = isSecure(c, base(c));
    const saved = decodeState(getCookie(c, stateCookieName(secure)));
    deleteCookie(c, stateCookieName(secure), { path: '/', secure });
    const fail = (code: string) => c.redirect(`${studio(c)}/?auth_error=${encodeURIComponent(code)}`, 302);

    if (c.req.query('error')) return fail(c.req.query('error') === 'access_denied' ? 'cancelled' : 'provider_error');
    const state = c.req.query('state') ?? '';
    const code = c.req.query('code') ?? '';
    if (!saved || saved.provider !== provider || !state || !timingSafeEqual(state, saved.state) || !code) {
      return fail('invalid_state');
    }

    try {
      const redirectUri = `${base(c)}/v1/auth/${provider}/callback`;
      const profile =
        provider === 'github'
          ? await fetchGitHubProfile(fetchFn, client, code, redirectUri)
          : await fetchGoogleProfile(fetchFn, client, code, redirectUri, saved.verifier);
      const { user } = await options.store.signIn(profile);
      await startSession(c, user.id);
      return c.redirect(`${studio(c)}${saved.returnTo}`, 302);
    } catch (err) {
      if (err instanceof OAuthError) {
        console.error(`[kopees] ${provider} sign-in failed: ${err.message}`);
        return fail(err.code);
      }
      throw err;
    }
  });

  app.get('/v1/auth/me', async (c) => {
    const session = await sessions.session(readSessionCookie(c));
    if (!session) return c.json({ error: 'Not signed in' }, 401);
    return c.json({
      user: session.user,
      workspaces: session.memberships.map((m) => ({
        id: m.workspaceId,
        name: m.workspaceName,
        role: m.role,
        onboarded: m.onboarded,
        region: regionOf(m.workspaceId),
      })),
      expiresAt: session.expiresAt,
      paidPlans: Boolean(billing),
      ...(isAdmin(session.user.email, options.adminEmail) && { admin: true }),
    });
  });

  app.post('/v1/auth/workspaces', async (c) => {
    const token = readSessionCookie(c);
    const session = await sessions.session(token);
    if (!session) return c.json({ error: 'Not signed in' }, 401);
    if (crossSite(c)) return c.json({ error: 'Cross-site request blocked' }, 403);
    const body = (await c.req.json().catch(() => null)) as { name?: unknown; region?: unknown } | null;
    const name = typeof body?.name === 'string' ? body.name.trim().slice(0, MAX_NAME) : '';
    if (!name) return c.json({ error: 'name must be a non-empty string' }, 400);
    const region = body?.region ?? null;
    if (region !== null && !offered(region)) return c.json({ error: UNKNOWN_REGION }, 400);
    // With paid plans, one free workspace each. The write itself checks the number.
    let max = OWNED_WORKSPACES_LIMIT;
    if (billing) {
      const owned = session.memberships.filter((m) => m.role === 'owner');
      const plans = await Promise.all(owned.map((m) => billing.planOf(m.workspaceId)));
      max = Math.min(max, plans.filter((plan) => plan !== 'free').length + 1);
    }
    const created = await options.store.createWorkspace(session.user.id, name, region, max);
    if (created === 'limit' && max < OWNED_WORKSPACES_LIMIT) {
      return c.json({ code: 'plan_limit', planLimit: 'workspaces', error: 'You can have one free workspace. Choose a paid plan for it in Settings → Billing, then you can add another.' }, 403);
    }
    if (created === 'limit') {
      return c.json({ code: 'workspace_limit', error: `You can own up to ${OWNED_WORKSPACES_LIMIT} workspaces.` }, 403);
    }
    // The cached session doesn't list the new workspace yet.
    await sessions.forget(token);
    return c.json({ workspace: { id: created.workspaceId, name: created.workspaceName, role: created.role, onboarded: created.onboarded, region } }, 201);
  });

  app.patch('/v1/auth/workspaces/:id', async (c) => {
    const token = readSessionCookie(c);
    const session = await sessions.session(token);
    if (!session) return c.json({ error: 'Not signed in' }, 401);
    if (crossSite(c)) return c.json({ error: 'Cross-site request blocked' }, 403);
    const update = parseWorkspaceUpdate(await c.req.json().catch(() => null));
    if (typeof update === 'string') return c.json({ error: update }, 400);
    let id = c.req.param('id');
    if (update.region) {
      if (!offered(update.region)) return c.json({ error: UNKNOWN_REGION }, 400);
      const moved = await options.store.chooseRegion(session.user.id, id, update.region);
      if (moved === 'not_found') return c.json({ error: 'Workspace not found' }, 404);
      if (moved === 'forbidden') return c.json({ error: 'Only an owner can choose where data is stored' }, 403);
      if (moved === 'in_use') return c.json({ code: 'region_fixed', error: "Where this workspace's data is stored can't be changed anymore" }, 409);
      id = moved.workspaceId;
      await sessions.forget(token);
    }
    const result = await options.store.updateWorkspace(session.user.id, id, update);
    if (result === 'not_found') return c.json({ error: 'Workspace not found' }, 404);
    if (result === 'forbidden') return c.json({ error: 'Only owners and admins can change this workspace' }, 403);
    await sessions.forget(token);
    // Choosing a region gives the workspace a new id.
    return c.json({ updated: true, workspaceId: id });
  });

  // Who is in a workspace (Studio's Share popover). Any member can see the list.
  app.get('/v1/auth/workspaces/:id/members', async (c) => {
    const session = await sessions.session(readSessionCookie(c));
    if (!session) return c.json({ error: 'Not signed in' }, 401);
    const members = await options.store.listMembers(session.user.id, c.req.param('id'));
    if (members === 'not_found') return c.json({ error: 'Workspace not found' }, 404);
    c.header('Cache-Control', 'no-store');
    return c.json({ members });
  });

  const changeMember = async (c: Context, role: MembershipRecord['role'] | null) => {
    const token = readSessionCookie(c);
    const session = await sessions.session(token);
    if (!session) return c.json({ error: 'Not signed in' }, 401);
    if (crossSite(c)) return c.json({ error: 'Cross-site request blocked' }, 403);
    const memberId = c.req.param('member')!;
    const result = await options.store.changeMember(session.user.id, c.req.param('id')!, memberId, role);
    if (result === 'not_found') return c.json({ error: 'Member not found' }, 404);
    if (result === 'forbidden') {
      return c.json({ error: 'Owners can manage everyone, and admins everyone but owners' }, 403);
    }
    if (result === 'last_owner') {
      return c.json({ code: result, error: 'A workspace needs an owner. Make someone else an owner first.' }, 409);
    }
    if (result === 'only_workspace') {
      return c.json({ code: result, error: "This is your only workspace, so you can't leave it." }, 409);
    }
    // Other people's cached sessions catch up within SESSION_CACHE_TTL_MS.
    if (memberId === session.user.id) await sessions.forget(token);
    return c.json({ updated: true });
  };

  app.patch('/v1/auth/workspaces/:id/members/:member', async (c) => {
    const role = ((await c.req.json().catch(() => null)) as { role?: unknown } | null)?.role;
    if (role !== 'owner' && role !== 'admin' && role !== 'member') return c.json({ error: 'role must be owner, admin or member' }, 400);
    return changeMember(c, role);
  });

  // Removes someone, or leaves the workspace when it's yourself.
  app.delete('/v1/auth/workspaces/:id/members/:member', (c) => changeMember(c, null));

  app.get('/v1/auth/workspaces/:id/invites', async (c) => {
    const session = await sessions.session(readSessionCookie(c));
    if (!session) return c.json({ error: 'Not signed in' }, 401);
    const invites = await options.store.listInvites(session.user.id, c.req.param('id'));
    if (typeof invites === 'string') return inviteDenied(c, invites);
    c.header('Cache-Control', 'no-store');
    return c.json({ invites });
  });

  app.post('/v1/auth/workspaces/:id/invites', async (c) => {
    const session = await sessions.session(readSessionCookie(c));
    if (!session) return c.json({ error: 'Not signed in' }, 401);
    if (crossSite(c)) return c.json({ error: 'Cross-site request blocked' }, 403);
    const input = parseInvite(await c.req.json().catch(() => null));
    if (typeof input === 'string') return c.json({ error: input }, 400);

    const workspaceId = c.req.param('id');
    const plan = await billing?.limitsOf(workspaceId);
    const maxMembers = plan?.members;
    if (plan && maxMembers != null) {
      const [members, pending] = await Promise.all([
        options.store.listMembers(session.user.id, workspaceId),
        options.store.listInvites(session.user.id, workspaceId),
      ]);
      // A new invite to the same address replaces the old one.
      const others = typeof pending === 'string' ? 0 : pending.filter((i) => i.email !== input.email).length;
      if (typeof members !== 'string' && members.length + others >= maxMembers && !members.some((m) => m.email === input.email)) {
        const size = maxMembers === 1 ? 'one person' : `${maxMembers} people, including pending invites`;
        return c.json({ code: 'plan_limit', planLimit: 'members', error: `This workspace's plan is for ${size}.${upgradeHint('members', plan)}` }, 403);
      }
    }
    const token = randomString(43); // ≈ 256 bits
    const invite = await options.store.createInvite(session.user.id, workspaceId, { ...input, tokenHash: await hashKey(token) });
    if (invite === 'already_member') return c.json({ error: `${input.email} is already in this workspace` }, 409);
    if (invite === 'limit') {
      return c.json({ error: `This workspace reached its limit of ${INVITE_DAILY_LIMIT} invites a day. Try again tomorrow.` }, 429);
    }
    if (typeof invite === 'string') return inviteDenied(c, invite);

    const link = inviteLink(studio(c), token);
    c.header('Cache-Control', 'no-store');
    if (options.mailer) {
      const workspaceName = session.memberships.find((m) => m.workspaceId === workspaceId)?.workspaceName ?? '';
      try {
        await options.mailer.send(
          inviteEmail({ to: invite.email, inviterName: session.user.name, workspaceName, role: invite.role, link, studioUrl: studio(c) }),
        );
        return c.json({ invite, sent: true }, 201);
      } catch (err) {
        // The invite is valid either way: hand back the link so it can still be shared.
        // Log the provider's code only: its message can contain the address.
        console.error(`[kopees] invite email failed: ${(err as { code?: string } | null)?.code ?? 'unknown error'}`);
      }
    }
    return c.json({ invite, sent: false, link }, 201);
  });

  app.delete('/v1/auth/workspaces/:id/invites/:invite', async (c) => {
    const session = await sessions.session(readSessionCookie(c));
    if (!session) return c.json({ error: 'Not signed in' }, 401);
    if (crossSite(c)) return c.json({ error: 'Cross-site request blocked' }, 403);
    const result = await options.store.revokeInvite(session.user.id, c.req.param('id'), c.req.param('invite'));
    if (result === 'not_found') return c.json({ error: 'Invite not found' }, 404);
    if (result === 'forbidden') return inviteDenied(c, result);
    return c.json({ revoked: true });
  });

  app.post('/v1/auth/invites/accept', async (c) => {
    const cookie = readSessionCookie(c);
    const session = await sessions.session(cookie);
    if (!session) return c.json({ error: 'Not signed in' }, 401);
    if (crossSite(c)) return c.json({ error: 'Cross-site request blocked' }, 403);
    const body = (await c.req.json().catch(() => null)) as { token?: unknown } | null;
    const token = typeof body?.token === 'string' ? body.token : '';
    const result = token ? await options.store.acceptInvite(session.user.id, await hashKey(token)) : 'invalid';
    if (result === 'wrong_email') {
      return c.json({ code: result, error: 'This invite was sent to a different email address. Sign in with that address to accept it.' }, 403);
    }
    if (result === 'expired') return c.json({ code: result, error: 'This invite has expired. Ask for a new one.' }, 410);
    if (result === 'invalid') {
      return c.json({ code: result, error: 'This invite is no longer valid. It may have been used, revoked or replaced by a newer one.' }, 404);
    }
    // The cached session doesn't list the new workspace yet.
    await sessions.forget(cookie);
    return c.json(result);
  });

  /** Cached keys and sessions run out by themselves in a minute or two, so a failure here isn't fatal. */
  const closed = async (workspaceIds: string[]) => {
    await options.onWorkspacesClosed?.(workspaceIds).catch((err: unknown) => console.error('[kopees] clearing cached keys failed', err));
  };
  const confirmation = async (c: Context): Promise<string> => {
    const body = (await c.req.json().catch(() => null)) as { confirm?: unknown } | null;
    return typeof body?.confirm === 'string' ? body.confirm : '';
  };

  app.delete('/v1/auth/workspaces/:id', async (c) => {
    const token = readSessionCookie(c);
    const session = await sessions.session(token);
    if (!session) return c.json({ error: 'Not signed in' }, 401);
    if (crossSite(c)) return c.json({ error: 'Cross-site request blocked' }, 403);
    const id = c.req.param('id');
    const owns = session.memberships.some((m) => m.workspaceId === id && m.role === 'owner');
    if (owns && (await stillPaying([id])).length > 0) {
      return c.json({ code: 'subscribed', error: 'This workspace has a paid plan. Cancel it in Settings → Billing first, so you’re not charged again.' }, 409);
    }
    const result = await options.store.closeWorkspace(session.user.id, id, await confirmation(c));
    if (result === 'not_found') return c.json({ error: 'Workspace not found' }, 404);
    if (result === 'forbidden') return c.json({ error: 'Only an owner can delete this workspace' }, 403);
    if (result === 'protected') return c.json({ code: result, error: "This is the server's own workspace, so it can't be deleted." }, 409);
    if (result === 'wrong_name') return c.json({ code: result, error: "That isn't the workspace's name." }, 400);
    if (result === 'only_workspace') {
      return c.json({ code: result, error: 'This is your only workspace. Create another one first, or delete your account.' }, 409);
    }
    await closed([id]);
    await sessions.forget(token);
    return c.json({ deleted: true, eraseAt: result.eraseAt });
  });

  app.post('/v1/auth/workspaces/:id/restore', async (c) => {
    const token = readSessionCookie(c);
    const session = await sessions.session(token);
    if (!session) return c.json({ error: 'Not signed in' }, 401);
    if (crossSite(c)) return c.json({ error: 'Cross-site request blocked' }, 403);
    const result = await options.store.restoreWorkspace(session.user.id, c.req.param('id'));
    if (result === 'not_found') return c.json({ error: "This workspace can't be restored. It may be erased already." }, 404);
    if (result === 'limit') {
      return c.json({ code: 'workspace_limit', error: `You can own up to ${OWNED_WORKSPACES_LIMIT} workspaces.` }, 403);
    }
    await sessions.forget(token);
    return c.json({ restored: true });
  });

  app.get('/v1/auth/account', async (c) => {
    const session = await sessions.session(readSessionCookie(c));
    if (!session) return c.json({ error: 'Not signed in' }, 401);
    c.header('Cache-Control', 'no-store');
    return c.json(await options.store.accountDeletionPlan(session.user.id));
  });

  app.delete('/v1/auth/account', async (c) => {
    const token = readSessionCookie(c);
    const session = await sessions.session(token);
    if (!session) return c.json({ error: 'Not signed in' }, 401);
    if (crossSite(c)) return c.json({ error: 'Cross-site request blocked' }, 403);
    const { deletes } = await options.store.accountDeletionPlan(session.user.id);
    const paying = await stillPaying(deletes.map((w) => w.id));
    if (paying.length > 0) {
      const names = deletes.filter((w) => paying.includes(w.id)).map((w) => `“${w.name}”`).join(', ');
      return c.json({ code: 'subscribed', error: `${names} still has a paid plan. Cancel it in Settings → Billing first, so you’re not charged again.` }, 409);
    }
    const result = await options.store.deleteAccount(session.user.id, await confirmation(c));
    if (result === 'not_found') return c.json({ error: 'Not signed in' }, 401);
    if (result === 'wrong_email') return c.json({ code: result, error: "That isn't your account's email." }, 400);
    if ('needsOwner' in result) {
      return c.json({ code: 'last_owner', error: 'Some workspaces need another owner first.', workspaces: result.needsOwner }, 409);
    }
    await closed(result.closed);
    await sessions.forget(token);
    const secure = isSecure(c, base(c));
    deleteCookie(c, sessionCookieName(secure), { path: '/', secure });
    return c.json({ deleted: true });
  });

  app.post('/v1/auth/logout', async (c) => {
    const token = readSessionCookie(c);
    if (token) {
      await options.store.deleteSession(await hashKey(token));
      await sessions.forget(token);
    }
    const secure = isSecure(c, base(c));
    deleteCookie(c, sessionCookieName(secure), { path: '/', secure });
    return c.json({ signedOut: true });
  });
}

