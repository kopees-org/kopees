import {
  OWNED_WORKSPACES_LIMIT,
  personalWorkspaceName,
  checkCloseWorkspace,
  checkMemberChange,
  sortMembers,
  type AuthStore,
  type ChooseRegionResult,
  type MemberRecord,
  type MemberChangeResult,
  type MembershipRecord,
  type OAuthProfile,
  type SessionRecord,
  type UserRecord,
  type WorkspaceUpdate,
  type WorkspaceUpdateResult,
} from '../auth.js';
import {
  CODES_PER_DAY,
  CODES_PER_DAY_TOTAL,
  CODES_PER_HOUR,
  CODE_ATTEMPTS,
  CODE_HOUR_MS,
  CODE_KEEP_MS,
  CODE_TTL_MS,
  inboxOf,
  type NewSignInCode,
  type SaveCodeResult,
  type UseCodeResult,
} from '../emailSignIn.js';
import {
  ACCOUNT_ERASE_DELAY_MS,
  RESTORE_WINDOW_MS,
  type AccountDeletionPlan,
  type CloseWorkspaceResult,
  type DeleteAccountResult,
  type RestoreWorkspaceResult,
} from '../erase.js';
import {
  INVITE_DAILY_LIMIT,
  INVITE_DAY_MS,
  INVITE_TTL_MS,
  type AcceptInviteResult,
  type CreateInviteResult,
  type InviteAccessError,
  type InviteRecord,
  type InviteRole,
  type NewInvite,
} from '../invites.js';
import { newId, slugify } from '../keys.js';
import { newWorkspaceId, type Region } from '../regions.js';
import type { SqlDatabase, SqlStatement } from './sql.js';

interface UserRow {
  id: string;
  email: string;
  name: string | null;
  avatar_url: string | null;
}

const toUser = (row: UserRow): UserRecord => ({ id: row.id, email: row.email, name: row.name, avatarUrl: row.avatar_url });

/** Users, sign-in accounts, sessions and memberships on SQL (D1 in production, SQLite on Node). */
export class SqlAuthStore implements AuthStore {
  constructor(private readonly db: SqlDatabase) {}

  async signIn(profile: OAuthProfile, retried = false): Promise<{ user: UserRecord; created: boolean }> {
    const linked = await this.db
      .prepare(
        `SELECT u.id, u.email, u.name, u.avatar_url FROM oauth_accounts a JOIN users u ON u.id = a.user_id
          WHERE a.provider = ? AND a.provider_user_id = ?`,
      )
      .bind(profile.provider, profile.providerUserId)
      .first<UserRow>();
    if (linked) return { user: toUser(linked), created: false };

    // Every way to sign in proves the email first, so the same email is the same person.
    const byEmail = await this.db
      .prepare('SELECT id, email, name, avatar_url FROM users WHERE email = ?')
      .bind(profile.email)
      .first<UserRow>();
    if (byEmail) {
      await this.db.batch([
        this.db
          .prepare('INSERT OR IGNORE INTO oauth_accounts (provider, provider_user_id, user_id) VALUES (?, ?, ?)')
          .bind(profile.provider, profile.providerUserId, byEmail.id),
        this.db
          .prepare("INSERT INTO audit_log (workspace_id, actor, action, target, metadata_json) SELECT workspace_id, ?, 'user.link_account', ?, ? FROM memberships WHERE user_id = ?")
          .bind(`user:${byEmail.id}`, byEmail.id, JSON.stringify({ provider: profile.provider }), byEmail.id),
      ]);
      return { user: toUser(byEmail), created: false };
    }

    const user: UserRecord = { id: newId('usr'), email: profile.email, name: profile.name, avatarUrl: profile.avatarUrl };
    const name = personalWorkspaceName(profile);
    const workspaceId = newWorkspaceId();
    // One transaction: the user never exists without their workspace.
    try {
      await this.db.batch([
      this.db
        .prepare('INSERT INTO users (id, email, name, avatar_url) VALUES (?, ?, ?, ?)')
        .bind(user.id, user.email, user.name, user.avatarUrl),
      this.db
        .prepare('INSERT INTO oauth_accounts (provider, provider_user_id, user_id) VALUES (?, ?, ?)')
        .bind(profile.provider, profile.providerUserId, user.id),
      this.db.prepare('INSERT INTO workspaces (id, name, slug) VALUES (?, ?, ?)').bind(workspaceId, name, slugify(name)),
      this.db
        .prepare("INSERT INTO memberships (workspace_id, user_id, role) VALUES (?, ?, 'owner')")
        .bind(workspaceId, user.id),
      this.db
        .prepare("INSERT INTO audit_log (workspace_id, actor, action, target, metadata_json) VALUES (?, ?, 'user.signup', ?, ?)")
        .bind(workspaceId, `user:${user.id}`, user.id, JSON.stringify({ provider: profile.provider })),
      ]);
    } catch (err) {
      // The same person signing in twice at once: the other request created the user first.
      if (!retried && /UNIQUE constraint failed/i.test(String((err as Error)?.message ?? err))) {
        return this.signIn(profile, true);
      }
      throw err;
    }
    return { user, created: true };
  }

  async createSession(userId: string, tokenHash: string, expiresAt: string): Promise<void> {
    await this.db.batch([
      this.db
        .prepare('INSERT INTO sessions (token_hash, user_id, expires_at) VALUES (?, ?, ?)')
        .bind(tokenHash, userId, expiresAt),
      // Housekeeping: drop expired sessions (indexed by idx_sessions_expiry).
      this.db.prepare('DELETE FROM sessions WHERE expires_at < ?').bind(new Date().toISOString()),
    ]);
  }

  async createSignInCode({ idHash, codeHash, email }: NewSignInCode): Promise<SaveCodeResult> {
    await this.deleteOldSignInCodes();
    const now = Date.now();
    // The limits are part of the write, so requests at once can't pass them.
    const saved = await this.db
      .prepare(
        `INSERT INTO sign_in_codes (id_hash, code_hash, email, inbox, created_at, expires_at) SELECT ?1, ?2, ?3, ?4, ?5, ?6
          WHERE (SELECT COUNT(*) FROM sign_in_codes WHERE inbox = ?4 AND created_at > ?7) < ${CODES_PER_HOUR}
            AND (SELECT COUNT(*) FROM sign_in_codes WHERE inbox = ?4) < ${CODES_PER_DAY}
            AND (SELECT COUNT(*) FROM sign_in_codes) < ${CODES_PER_DAY_TOTAL}
          RETURNING id_hash`,
      )
      .bind(
        idHash,
        codeHash,
        email,
        inboxOf(email),
        new Date(now).toISOString(),
        new Date(now + CODE_TTL_MS).toISOString(),
        new Date(now - CODE_HOUR_MS).toISOString(),
      )
      .first();
    if (saved) return 'ok';
    const sent = await this.db.prepare('SELECT COUNT(*) AS n FROM sign_in_codes').first<{ n: number }>();
    return (sent?.n ?? 0) >= CODES_PER_DAY_TOTAL ? 'server_limit' : 'limit';
  }

  async useSignInCode(idHash: string, codeHash: string): Promise<UseCodeResult> {
    // One statement, so tries at once are all counted and a code can't be used twice.
    const row = await this.db
      .prepare(
        `UPDATE sign_in_codes SET attempts = attempts + 1, used_at = CASE WHEN code_hash = ?2 THEN ?3 END
          WHERE id_hash = ?1 AND used_at IS NULL AND expires_at > ?3 AND attempts < ${CODE_ATTEMPTS}
          RETURNING email, attempts, used_at`,
      )
      .bind(idHash, codeHash, new Date().toISOString())
      .first<{ email: string; attempts: number; used_at: string | null }>();
    if (row?.used_at) return { email: row.email };
    return row && row.attempts < CODE_ATTEMPTS ? 'wrong' : 'expired';
  }

  async deleteOldSignInCodes(): Promise<void> {
    await this.db.prepare('DELETE FROM sign_in_codes WHERE created_at <= ?').bind(new Date(Date.now() - CODE_KEEP_MS).toISOString()).run();
  }

  async getSession(tokenHash: string): Promise<SessionRecord | null> {
    const row = await this.db
      .prepare(
        `SELECT s.expires_at, u.id, u.email, u.name, u.avatar_url FROM sessions s JOIN users u ON u.id = s.user_id
          WHERE s.token_hash = ? AND s.expires_at > ?`,
      )
      .bind(tokenHash, new Date().toISOString())
      .first<UserRow & { expires_at: string }>();
    if (!row) return null;
    const { results } = await this.db
      .prepare(
        `SELECT m.workspace_id, w.name AS workspace_name, m.role, w.onboarded_at FROM memberships m
          JOIN workspaces w ON w.id = m.workspace_id
          WHERE m.user_id = ? ORDER BY m.created_at, m.workspace_id`,
      )
      .bind(row.id)
      .all<{ workspace_id: string; workspace_name: string; role: MembershipRecord['role']; onboarded_at: string | null }>();
    return {
      user: toUser(row),
      expiresAt: row.expires_at,
      memberships: results.map((m) => ({
        workspaceId: m.workspace_id,
        workspaceName: m.workspace_name,
        role: m.role,
        onboarded: m.onboarded_at !== null,
      })),
    };
  }

  async deleteSession(tokenHash: string): Promise<void> {
    await this.db.prepare('DELETE FROM sessions WHERE token_hash = ?').bind(tokenHash).run();
  }

  async createWorkspace(userId: string, name: string, region?: Region | null, max = OWNED_WORKSPACES_LIMIT): Promise<MembershipRecord | 'limit'> {
    const id = newWorkspaceId(region);
    // One transaction, with the limit checked in the write, so requests at once can't pass it.
    // The later statements add nothing when the workspace wasn't created.
    await this.db.batch([
      this.db
        .prepare(
          `INSERT INTO workspaces (id, name, slug) SELECT ?, ?, ?
            WHERE (SELECT COUNT(*) FROM memberships WHERE user_id = ? AND role = 'owner') < ?`,
        )
        .bind(id, name, slugify(name), userId, Math.min(max, OWNED_WORKSPACES_LIMIT)),
      this.db
        .prepare("INSERT INTO memberships (workspace_id, user_id, role) SELECT id, ?, 'owner' FROM workspaces WHERE id = ?")
        .bind(userId, id),
      this.db
        .prepare("INSERT INTO audit_log (workspace_id, actor, action, target) SELECT id, ?, 'workspace.create', id FROM workspaces WHERE id = ?")
        .bind(`user:${userId}`, id),
    ]);
    const created = await this.db.prepare('SELECT id FROM workspaces WHERE id = ?').bind(id).first();
    return created ? { workspaceId: id, workspaceName: name, role: 'owner', onboarded: false } : 'limit';
  }

  async chooseRegion(userId: string, workspaceId: string, region: Region): Promise<ChooseRegionResult> {
    const current = await this.db
      .prepare('SELECT w.name, m.role FROM memberships m JOIN workspaces w ON w.id = m.workspace_id WHERE m.user_id = ? AND w.id = ?')
      .bind(userId, workspaceId)
      .first<{ name: string; role: MembershipRecord['role'] }>();
    if (!current) return 'not_found';
    if (current.role !== 'owner') return 'forbidden';
    const id = newWorkspaceId(region);
    // One transaction, with the checks in the first write. The others do nothing if it didn't happen.
    const moved = 'EXISTS (SELECT 1 FROM workspaces WHERE id = ?)';
    await this.db.batch([
      this.db
        .prepare(
          `INSERT INTO workspaces (id, name, slug) SELECT ?, ?, ?
            WHERE EXISTS (SELECT 1 FROM workspaces WHERE id = ? AND onboarded_at IS NULL)
              AND (SELECT COUNT(*) FROM memberships WHERE workspace_id = ?) = 1
              AND NOT EXISTS (SELECT 1 FROM api_keys WHERE workspace_id = ?)
              AND NOT EXISTS (SELECT 1 FROM invites WHERE workspace_id = ?)
              AND NOT EXISTS (SELECT 1 FROM billing WHERE workspace_id = ?)`,
        )
        .bind(id, current.name, slugify(current.name), workspaceId, workspaceId, workspaceId, workspaceId, workspaceId),
      this.db.prepare(`UPDATE memberships SET workspace_id = ? WHERE workspace_id = ? AND ${moved}`).bind(id, workspaceId, id),
      this.db.prepare(`UPDATE audit_log SET workspace_id = ? WHERE workspace_id = ? AND ${moved}`).bind(id, workspaceId, id),
      this.db.prepare(`DELETE FROM workspaces WHERE id = ? AND ${moved}`).bind(workspaceId, id),
      this.db
        .prepare("INSERT INTO audit_log (workspace_id, actor, action, target) SELECT id, ?, 'workspace.region', ? FROM workspaces WHERE id = ?")
        .bind(`user:${userId}`, region, id),
    ]);
    const created = await this.db.prepare('SELECT id FROM workspaces WHERE id = ?').bind(id).first();
    return created ? { workspaceId: id } : 'in_use';
  }

  async updateWorkspace(userId: string, workspaceId: string, update: WorkspaceUpdate): Promise<WorkspaceUpdateResult> {
    const membership = await this.db
      .prepare('SELECT role FROM memberships WHERE user_id = ? AND workspace_id = ?')
      .bind(userId, workspaceId)
      .first<{ role: MembershipRecord['role'] }>();
    if (!membership) return 'not_found';
    if (membership.role === 'member') return 'forbidden';
    await this.db.batch([
      this.db
        .prepare(
          `UPDATE workspaces SET
             name = COALESCE(?, name),
             setup_json = COALESCE(?, setup_json),
             onboarded_at = CASE WHEN ? = 1 THEN COALESCE(onboarded_at, strftime('%Y-%m-%dT%H:%M:%fZ', 'now')) ELSE onboarded_at END
           WHERE id = ?`,
        )
        .bind(update.name ?? null, update.setup ? JSON.stringify(update.setup) : null, update.onboarded ? 1 : 0, workspaceId),
      this.db
        .prepare("INSERT INTO audit_log (workspace_id, actor, action, target, metadata_json) VALUES (?, ?, 'workspace.update', ?, ?)")
        .bind(workspaceId, `user:${userId}`, workspaceId, JSON.stringify({ fields: Object.keys(update) })),
    ]);
    return 'ok';
  }

  async listMembers(userId: string, workspaceId: string): Promise<MemberRecord[] | 'not_found'> {
    const { results } = await this.db
      .prepare(
        `SELECT u.id, u.email, u.name, u.avatar_url, m.role, m.created_at FROM memberships m
          JOIN users u ON u.id = m.user_id
          WHERE m.workspace_id = ?
            AND EXISTS (SELECT 1 FROM memberships me WHERE me.workspace_id = m.workspace_id AND me.user_id = ?)`,
      )
      .bind(workspaceId, userId)
      .all<UserRow & { role: MembershipRecord['role']; created_at: string }>();
    if (results.length === 0) return 'not_found';
    return sortMembers(
      results.map((r) => ({ userId: r.id, email: r.email, name: r.name, avatarUrl: r.avatar_url, role: r.role, joinedAt: r.created_at })),
    );
  }

  async changeMember(
    userId: string,
    workspaceId: string,
    memberId: string,
    role: MembershipRecord['role'] | null,
  ): Promise<MemberChangeResult> {
    const state = await this.db
      .prepare(
        `SELECT
           (SELECT role FROM memberships WHERE workspace_id = ?1 AND user_id = ?2) AS actor,
           (SELECT role FROM memberships WHERE workspace_id = ?1 AND user_id = ?3) AS target,
           (SELECT COUNT(*) FROM memberships WHERE workspace_id = ?1 AND role = 'owner') AS owners,
           (SELECT COUNT(*) FROM memberships WHERE user_id = ?3) AS workspaces`,
      )
      .bind(workspaceId, userId, memberId)
      .first<{ actor: MembershipRecord['role'] | null; target: MembershipRecord['role'] | null; owners: number; workspaces: number }>();
    const result = checkMemberChange({
      actor: state?.actor ?? undefined,
      target: state?.target ?? undefined,
      self: userId === memberId,
      next: role,
      owners: Number(state?.owners ?? 0),
      workspaces: Number(state?.workspaces ?? 0),
    });
    if (result !== 'ok') return result;

    // Checked again in the write, so two owners stepping down at once can't leave none.
    const guard = `workspace_id = ?1 AND user_id = ?2 AND (role <> 'owner' OR ?3 = 'owner'
      OR (SELECT COUNT(*) FROM memberships o WHERE o.workspace_id = ?1 AND o.role = 'owner') > 1)`;
    const change = role
      ? this.db.prepare(`UPDATE memberships SET role = ?3 WHERE ${guard}`)
      : this.db.prepare(`DELETE FROM memberships WHERE ${guard}`);
    await change.bind(workspaceId, memberId, role ?? '').run();
    const now = await this.db
      .prepare('SELECT role FROM memberships WHERE workspace_id = ? AND user_id = ?')
      .bind(workspaceId, memberId)
      .first<{ role: string }>();
    if ((now?.role ?? null) !== role) return 'last_owner';
    await this.db
      .prepare('INSERT INTO audit_log (workspace_id, actor, action, target, metadata_json) VALUES (?, ?, ?, ?, ?)')
      .bind(workspaceId, `user:${userId}`, role ? 'member.role' : 'member.remove', memberId, JSON.stringify({ from: state!.target, to: role }))
      .run();
    return 'ok';
  }

  /** Null when the user may manage the workspace's invites. */
  private async inviteAccess(userId: string, workspaceId: string): Promise<InviteAccessError | null> {
    const membership = await this.db
      .prepare('SELECT role FROM memberships WHERE user_id = ? AND workspace_id = ?')
      .bind(userId, workspaceId)
      .first<{ role: MembershipRecord['role'] }>();
    if (!membership) return 'not_found';
    return membership.role === 'member' ? 'forbidden' : null;
  }

  async createInvite(userId: string, workspaceId: string, invite: NewInvite): Promise<CreateInviteResult> {
    const denied = await this.inviteAccess(userId, workspaceId);
    if (denied) return denied;
    const now = Date.now();
    const state = await this.db
      .prepare(
        `SELECT
           EXISTS (SELECT 1 FROM memberships m JOIN users u ON u.id = m.user_id WHERE m.workspace_id = ? AND u.email = ?) AS is_member,
           (SELECT COUNT(*) FROM invites WHERE workspace_id = ? AND created_at > ?) AS today`,
      )
      .bind(workspaceId, invite.email, workspaceId, new Date(now - INVITE_DAY_MS).toISOString())
      .first<{ is_member: number; today: number }>();
    if (state?.is_member) return 'already_member';
    if ((state?.today ?? 0) >= INVITE_DAILY_LIMIT) return 'limit';

    const record: InviteRecord = {
      id: newId('inv'),
      email: invite.email,
      role: invite.role,
      createdAt: new Date(now).toISOString(),
      expiresAt: new Date(now + INVITE_TTL_MS).toISOString(),
    };
    await this.db.batch([
      // One live link per address: a new invite replaces the pending one.
      this.db
        .prepare('UPDATE invites SET revoked_at = ? WHERE workspace_id = ? AND email = ? AND accepted_at IS NULL AND revoked_at IS NULL')
        .bind(record.createdAt, workspaceId, record.email),
      this.db
        .prepare(
          `INSERT INTO invites (id, workspace_id, email, role, token_hash, invited_by, created_at, expires_at)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
        )
        .bind(record.id, workspaceId, record.email, record.role, invite.tokenHash, userId, record.createdAt, record.expiresAt),
      this.db
        .prepare("INSERT INTO audit_log (workspace_id, actor, action, target, metadata_json) VALUES (?, ?, 'invite.create', ?, ?)")
        .bind(workspaceId, `user:${userId}`, record.id, JSON.stringify({ role: record.role })),
    ]);
    return record;
  }

  async listInvites(userId: string, workspaceId: string): Promise<InviteRecord[] | InviteAccessError> {
    const denied = await this.inviteAccess(userId, workspaceId);
    if (denied) return denied;
    const { results } = await this.db
      .prepare(
        `SELECT id, email, role, created_at, expires_at FROM invites
          WHERE workspace_id = ? AND accepted_at IS NULL AND revoked_at IS NULL AND expires_at > ?
          ORDER BY created_at DESC, rowid DESC`,
      )
      .bind(workspaceId, new Date().toISOString())
      .all<{ id: string; email: string; role: InviteRole; created_at: string; expires_at: string }>();
    return results.map((r) => ({ id: r.id, email: r.email, role: r.role, createdAt: r.created_at, expiresAt: r.expires_at }));
  }

  async revokeInvite(userId: string, workspaceId: string, inviteId: string): Promise<'ok' | InviteAccessError> {
    const denied = await this.inviteAccess(userId, workspaceId);
    if (denied) return denied;
    const now = new Date().toISOString();
    const pending = await this.db
      .prepare('SELECT id FROM invites WHERE id = ? AND workspace_id = ? AND accepted_at IS NULL AND revoked_at IS NULL AND expires_at > ?')
      .bind(inviteId, workspaceId, now)
      .first();
    if (!pending) return 'not_found';
    await this.db.batch([
      this.db.prepare('UPDATE invites SET revoked_at = ? WHERE id = ? AND accepted_at IS NULL').bind(now, inviteId),
      this.db
        .prepare("INSERT INTO audit_log (workspace_id, actor, action, target) VALUES (?, ?, 'invite.revoke', ?)")
        .bind(workspaceId, `user:${userId}`, inviteId),
    ]);
    return 'ok';
  }

  async acceptInvite(userId: string, tokenHash: string): Promise<AcceptInviteResult> {
    const load = () =>
      this.db
        .prepare(
          `SELECT i.id, i.workspace_id, i.email, i.expires_at, i.accepted_by, i.accepted_at, i.revoked_at,
                  w.name AS workspace_name, u.email AS user_email,
                  EXISTS (SELECT 1 FROM memberships m WHERE m.workspace_id = i.workspace_id AND m.user_id = u.id) AS is_member
             FROM invites i JOIN workspaces w ON w.id = i.workspace_id AND w.deleted_at IS NULL JOIN users u ON u.id = ?
            WHERE i.token_hash = ?`,
        )
        .bind(userId, tokenHash)
        .first<{
          id: string;
          workspace_id: string;
          email: string;
          expires_at: string;
          accepted_by: string | null;
          accepted_at: string | null;
          revoked_at: string | null;
          workspace_name: string;
          user_email: string;
          is_member: number;
        }>();

    let invite = await load();
    if (!invite || invite.revoked_at) return 'invalid';
    if (invite.email !== invite.user_email) return 'wrong_email';
    if (!invite.accepted_at) {
      const now = new Date().toISOString();
      if (invite.expires_at <= now) return 'expired';
      // One transaction, and each step depends on the claim, so an invite revoked or used in
      // the meantime adds nobody.
      const claimed = 'FROM invites WHERE id = ? AND accepted_by = ? AND accepted_at = ?';
      await this.db.batch([
        this.db
          .prepare(
            `UPDATE invites SET accepted_at = ?, accepted_by = ? WHERE id = ? AND accepted_at IS NULL AND revoked_at IS NULL
              AND EXISTS (SELECT 1 FROM workspaces w WHERE w.id = invites.workspace_id AND w.deleted_at IS NULL)`,
          )
          .bind(now, userId, invite.id),
        this.db
          .prepare(`INSERT INTO audit_log (workspace_id, actor, action, target, metadata_json) SELECT workspace_id, ?, 'invite.accept', id, ? ${claimed}`)
          .bind(`user:${userId}`, JSON.stringify({ userId }), invite.id, userId, now),
        // Someone who is already a member keeps the role they have.
        this.db
          .prepare(`INSERT OR IGNORE INTO memberships (workspace_id, user_id, role) SELECT workspace_id, accepted_by, role ${claimed}`)
          .bind(invite.id, userId, now),
      ]);
      invite = await load();
    }
    if (!invite || invite.accepted_by !== userId || !invite.is_member) return 'invalid';
    return { workspaceId: invite.workspace_id, workspaceName: invite.workspace_name };
  }

  async closeWorkspace(userId: string, workspaceId: string, confirm: string): Promise<CloseWorkspaceResult> {
    const current = await this.db
      .prepare(
        `SELECT w.name, m.role, (SELECT COUNT(*) FROM memberships WHERE user_id = ?1) AS workspaces
           FROM memberships m JOIN workspaces w ON w.id = m.workspace_id WHERE m.user_id = ?1 AND w.id = ?2`,
      )
      .bind(userId, workspaceId)
      .first<{ name: string; role: MembershipRecord['role']; workspaces: number }>();
    if (!current) return 'not_found';
    const denied = checkCloseWorkspace({ workspaceId, confirm, ...current });
    if (denied) return denied;
    const now = Date.now();
    const eraseAt = new Date(now + RESTORE_WINDOW_MS).toISOString();
    // One transaction, with the owner checked again in the first write. The others follow it.
    await this.db.batch([
      this.db
        .prepare(
          `UPDATE workspaces SET deleted_at = ?1, erase_at = ?2 WHERE id = ?3 AND deleted_at IS NULL
             AND EXISTS (SELECT 1 FROM memberships WHERE workspace_id = ?3 AND user_id = ?4 AND role = 'owner')`,
        )
        .bind(new Date(now).toISOString(), eraseAt, workspaceId, userId),
      this.db
        .prepare(`INSERT INTO audit_log (workspace_id, actor, action, target)
          SELECT id, ?1, 'workspace.delete', id FROM workspaces WHERE id = ?2 AND deleted_at IS NOT NULL
             AND EXISTS (SELECT 1 FROM memberships WHERE workspace_id = ?2)`)
        .bind(`user:${userId}`, workspaceId),
      ...this.moveMembersOut('w.id = ?', [workspaceId]),
    ]);
    const closed = await this.db.prepare('SELECT erase_at FROM workspaces WHERE id = ?').bind(workspaceId).first<{ erase_at: string | null }>();
    return closed?.erase_at ? { eraseAt: closed.erase_at } : 'forbidden';
  }

  /** Moves the members of closed workspaces that match `which` to `closed_memberships`. */
  private moveMembersOut(which: string, params: string[]): SqlStatement[] {
    const closed = `SELECT w.id FROM workspaces w WHERE w.deleted_at IS NOT NULL AND ${which}`;
    return [
      this.db
        .prepare(
          `INSERT OR IGNORE INTO closed_memberships (workspace_id, user_id, role, created_at)
            SELECT workspace_id, user_id, role, created_at FROM memberships WHERE workspace_id IN (${closed})`,
        )
        .bind(...params),
      this.db.prepare(`DELETE FROM memberships WHERE workspace_id IN (${closed})`).bind(...params),
    ];
  }

  /** `actor` is who did it, for the audit log: the owner, unless an admin did it for them. */
  async restoreWorkspace(userId: string, workspaceId: string, actor = `user:${userId}`): Promise<RestoreWorkspaceResult> {
    const now = new Date().toISOString();
    const state = await this.db
      .prepare(
        `SELECT (SELECT COUNT(*) FROM memberships WHERE user_id = ?1 AND role = 'owner') AS owned
           FROM closed_memberships m JOIN workspaces w ON w.id = m.workspace_id
          WHERE m.user_id = ?1 AND m.role = 'owner' AND w.id = ?2 AND w.erase_at > ?3`,
      )
      .bind(userId, workspaceId, now)
      .first<{ owned: number }>();
    if (!state) return 'not_found';
    if (Number(state.owned) >= OWNED_WORKSPACES_LIMIT) return 'limit';
    const open = 'EXISTS (SELECT 1 FROM workspaces WHERE id = ?1 AND deleted_at IS NULL)';
    await this.db.batch([
      // Checked again, so a workspace that is being erased can't come back halfway.
      this.db.prepare('UPDATE workspaces SET deleted_at = NULL, erase_at = NULL WHERE id = ? AND erase_at > ?').bind(workspaceId, now),
      this.db
        .prepare(
          `INSERT INTO audit_log (workspace_id, actor, action, target)
            SELECT ?1, ?2, 'workspace.restore', ?1 WHERE ${open} AND EXISTS (SELECT 1 FROM closed_memberships WHERE workspace_id = ?1)`,
        )
        .bind(workspaceId, actor),
      this.db
        .prepare(
          `INSERT OR IGNORE INTO memberships (workspace_id, user_id, role, created_at)
            SELECT workspace_id, user_id, role, created_at FROM closed_memberships WHERE workspace_id = ?1 AND ${open}`,
        )
        .bind(workspaceId),
      this.db.prepare(`DELETE FROM closed_memberships WHERE workspace_id = ?1 AND ${open}`).bind(workspaceId),
    ]);
    const restored = await this.db.prepare('SELECT id FROM workspaces WHERE id = ? AND deleted_at IS NULL').bind(workspaceId).first();
    return restored ? 'ok' : 'not_found';
  }

  async accountDeletionPlan(userId: string): Promise<AccountDeletionPlan> {
    const [open, closed] = await Promise.all([
      this.db
        .prepare(
          `SELECT w.id, w.name, m.role,
                  (SELECT COUNT(*) FROM memberships o WHERE o.workspace_id = w.id AND o.user_id <> ?1) AS others,
                  (SELECT COUNT(*) FROM memberships o WHERE o.workspace_id = w.id AND o.user_id <> ?1 AND o.role = 'owner') AS owners
             FROM memberships m JOIN workspaces w ON w.id = m.workspace_id
            WHERE m.user_id = ?1 ORDER BY m.created_at, w.id`,
        )
        .bind(userId)
        .all<{ id: string; name: string; role: string; others: number; owners: number }>(),
      this.db
        .prepare(
          `SELECT w.id, w.name, w.erase_at FROM closed_memberships m JOIN workspaces w ON w.id = m.workspace_id
            WHERE m.user_id = ? AND m.role = 'owner' AND w.erase_at > ? ORDER BY w.erase_at, w.id`,
        )
        .bind(userId, new Date().toISOString())
        .all<{ id: string; name: string; erase_at: string }>(),
    ]);
    const named = ({ id, name }: { id: string; name: string }) => ({ id, name });
    return {
      // The server's own workspace stays, without this member.
      deletes: open.results.filter((w) => Number(w.others) === 0 && w.id !== 'default').map(named),
      needsOwner: open.results.filter((w) => w.role === 'owner' && Number(w.others) > 0 && Number(w.owners) === 0).map(named),
      restorable: closed.results.map((w) => ({ ...named(w), eraseAt: w.erase_at })),
    };
  }

  async deleteAccount(userId: string, confirm: string): Promise<DeleteAccountResult> {
    const user = await this.db.prepare('SELECT email FROM users WHERE id = ?').bind(userId).first<{ email: string }>();
    if (!user) return 'not_found';
    if (confirm.trim().toLowerCase() !== user.email.toLowerCase()) return 'wrong_email';

    const now = Date.now();
    // One transaction. Every step checks again that no workspace would lose its last owner,
    // so if someone joined or stepped down just now, either all of it happens or nothing.
    const allowed = `NOT EXISTS (
      SELECT 1 FROM memberships m WHERE m.user_id = ?1 AND m.role = 'owner'
         AND EXISTS (SELECT 1 FROM memberships o WHERE o.workspace_id = m.workspace_id AND o.user_id <> ?1)
         AND NOT EXISTS (SELECT 1 FROM memberships o WHERE o.workspace_id = m.workspace_id AND o.user_id <> ?1 AND o.role = 'owner'))`;
    const onlyMember = `id <> 'default'
      AND EXISTS (SELECT 1 FROM memberships m WHERE m.workspace_id = workspaces.id AND m.user_id = ?1)
      AND NOT EXISTS (SELECT 1 FROM memberships m WHERE m.workspace_id = workspaces.id AND m.user_id <> ?1)`;
    const deletedAt = new Date(now).toISOString();
    const { deletes } = await this.accountDeletionPlan(userId);
    await this.db.batch([
      this.db
        .prepare(`UPDATE workspaces SET deleted_at = ?2, erase_at = ?3 WHERE deleted_at IS NULL AND ${onlyMember} AND ${allowed}`)
        .bind(userId, deletedAt, new Date(now + ACCOUNT_ERASE_DELAY_MS).toISOString()),
      this.db.prepare(`DELETE FROM invites WHERE email = ?2 AND ${allowed}`).bind(userId, user.email),
      this.db.prepare(`DELETE FROM sign_in_codes WHERE email = ?2 AND ${allowed}`).bind(userId, user.email),
      // Takes the sign-in links, sessions and memberships along.
      this.db.prepare(`DELETE FROM users WHERE id = ?1 AND ${allowed}`).bind(userId),
    ]);
    const left = await this.db.prepare('SELECT id FROM users WHERE id = ?').bind(userId).first();
    if (left) return { needsOwner: (await this.accountDeletionPlan(userId)).needsOwner };
    return { closed: deletes.map((w) => w.id) };
  }

  async dueWorkspaces(now: string, limit: number): Promise<string[]> {
    const { results } = await this.db
      .prepare('SELECT id FROM workspaces WHERE erase_at IS NOT NULL AND erase_at <= ? ORDER BY erase_at LIMIT ?')
      .bind(now, limit)
      .all<{ id: string }>();
    return results.map((r) => r.id);
  }

  async eraseWorkspace(workspaceId: string): Promise<void> {
    const closed = 'EXISTS (SELECT 1 FROM workspaces WHERE id = ?1 AND deleted_at IS NOT NULL)';
    await this.db.batch([
      // These tables don't reference `workspaces`. Every other one follows its row.
      this.db.prepare(`DELETE FROM agent_usage WHERE workspace_id = ?1 AND ${closed}`).bind(workspaceId),
      this.db.prepare(`DELETE FROM agent_memory WHERE workspace_id = ?1 AND ${closed}`).bind(workspaceId),
      this.db.prepare(`DELETE FROM agent_chats WHERE workspace_id = ?1 AND ${closed}`).bind(workspaceId),
      this.db.prepare(`DELETE FROM brand_assets WHERE workspace_id = ?1 AND ${closed}`).bind(workspaceId),
      this.db.prepare('DELETE FROM workspaces WHERE id = ? AND deleted_at IS NOT NULL').bind(workspaceId),
    ]);
  }

  /** The stored first-run setup, or null. */
  async setupOf(workspaceId: string): Promise<unknown> {
    const row = await this.db.prepare('SELECT setup_json FROM workspaces WHERE id = ?').bind(workspaceId).first<{ setup_json: string | null }>();
    return row?.setup_json ? JSON.parse(row.setup_json) : null;
  }
}
