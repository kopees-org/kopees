import {
  personalWorkspaceName,
  sortMembers,
  type AuthStore,
  type MemberRecord,
  type MembershipRecord,
  type OAuthProfile,
  type SessionRecord,
  type UserRecord,
  type WorkspaceUpdate,
  type WorkspaceUpdateResult,
} from '../auth.js';
import { newId, slugify } from '../keys.js';
import type { SqlDatabase } from './sql.js';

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

    // Both providers only hand us verified emails, so the same email is the same person.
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
    const workspaceId = newId('ws');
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

  /** The stored first-run setup, or null. */
  async setupOf(workspaceId: string): Promise<unknown> {
    const row = await this.db.prepare('SELECT setup_json FROM workspaces WHERE id = ?').bind(workspaceId).first<{ setup_json: string | null }>();
    return row?.setup_json ? JSON.parse(row.setup_json) : null;
  }
}
