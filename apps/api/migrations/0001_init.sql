-- Kopees schema v1.
--
-- One SQLite dialect for both runtimes:
--   * Cloudflare D1 (production): `npx wrangler d1 migrations apply <db>` reads this folder.
--   * Node self-hosting (DATABASE_PATH): `applyMigrations()` in src/db/migrate.ts applies the
--     same files and records them in the same `d1_migrations` table, so the two stay compatible.
--
-- Rules for future migrations: add a new numbered file, never edit an applied one, and give
-- new columns a DEFAULT so older rows stay valid.

-- ── Accounts ───────────────────────────────────────────────────────────────

CREATE TABLE users (
  id          TEXT PRIMARY KEY,
  email       TEXT NOT NULL UNIQUE,
  name        TEXT,
  avatar_url  TEXT,
  created_at  TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
);

-- A user can sign in with several providers (GitHub, Google).
CREATE TABLE oauth_accounts (
  provider          TEXT NOT NULL,
  provider_user_id  TEXT NOT NULL,
  user_id           TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  created_at        TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
  PRIMARY KEY (provider, provider_user_id)
);
CREATE INDEX idx_oauth_accounts_user ON oauth_accounts(user_id);

-- Only a hash of the session token is stored; the token itself lives in the cookie.
CREATE TABLE sessions (
  token_hash  TEXT PRIMARY KEY,
  user_id     TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  expires_at  TEXT NOT NULL,
  created_at  TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
);
CREATE INDEX idx_sessions_user ON sessions(user_id);
CREATE INDEX idx_sessions_expiry ON sessions(expires_at);

-- ── Workspaces ─────────────────────────────────────────────────────────────

CREATE TABLE workspaces (
  id          TEXT PRIMARY KEY,
  name        TEXT NOT NULL,
  slug        TEXT NOT NULL UNIQUE,
  created_at  TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
);

-- Self-hosted Kopees runs as this single workspace.
INSERT INTO workspaces (id, name, slug) VALUES ('default', 'Default workspace', 'default');

CREATE TABLE memberships (
  workspace_id  TEXT NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE,
  user_id       TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  role          TEXT NOT NULL CHECK (role IN ('owner', 'admin', 'member')),
  created_at    TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
  PRIMARY KEY (workspace_id, user_id)
);
CREATE INDEX idx_memberships_user ON memberships(user_id);

-- `secret` keys: Studio, MCP and publishing. `publishable` keys: shipped in mobile apps,
-- read flows and send events only. Only a hash is stored; `prefix` is the public lookup id.
CREATE TABLE api_keys (
  id            TEXT PRIMARY KEY,
  workspace_id  TEXT NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE,
  kind          TEXT NOT NULL CHECK (kind IN ('secret', 'publishable')),
  prefix        TEXT NOT NULL UNIQUE,
  key_hash      TEXT NOT NULL,
  name          TEXT,
  created_at    TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
  last_used_at  TEXT,
  revoked_at    TEXT
);
CREATE INDEX idx_api_keys_workspace ON api_keys(workspace_id);

-- ── Flows ──────────────────────────────────────────────────────────────────

-- The live flow per A/B variant: what GET /v1/flows/:placement serves.
-- The primary key also serves the (workspace_id, placement) lookup.
CREATE TABLE placement_variants (
  workspace_id  TEXT NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE,
  placement     TEXT NOT NULL,
  variant_id    TEXT NOT NULL,
  weight        INTEGER NOT NULL DEFAULT 100 CHECK (weight BETWEEN 0 AND 100),
  version       INTEGER NOT NULL,
  flow_json     TEXT NOT NULL,
  updated_at    TEXT NOT NULL,
  PRIMARY KEY (workspace_id, placement, variant_id)
);

-- Every published version, immutable: history and rollback.
CREATE TABLE flow_versions (
  workspace_id  TEXT NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE,
  placement     TEXT NOT NULL,
  variant_id    TEXT NOT NULL,
  version       INTEGER NOT NULL,
  flow_json     TEXT NOT NULL,
  created_by    TEXT,
  created_at    TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
  PRIMARY KEY (workspace_id, placement, variant_id, version)
);
CREATE INDEX idx_flow_versions_recent ON flow_versions(workspace_id, placement, created_at);

-- ── Analytics ──────────────────────────────────────────────────────────────

-- Raw SDK events, pruned by age. Funnels are computed with one grouped query over the
-- index below. user_id is the app's anonymous id; no personal data is stored.
CREATE TABLE events (
  id            INTEGER PRIMARY KEY AUTOINCREMENT,
  workspace_id  TEXT NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE,
  placement     TEXT NOT NULL,
  variant_id    TEXT NOT NULL,
  event         TEXT NOT NULL,
  screen_id     TEXT,
  user_id       TEXT NOT NULL,
  occurred_at   INTEGER NOT NULL
);
CREATE INDEX idx_events_funnel ON events(workspace_id, placement, variant_id, event, screen_id, user_id);
CREATE INDEX idx_events_age ON events(occurred_at);

-- ── Audit ──────────────────────────────────────────────────────────────────

-- Who published what, and who created or revoked keys.
CREATE TABLE audit_log (
  id             INTEGER PRIMARY KEY AUTOINCREMENT,
  workspace_id   TEXT NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE,
  actor          TEXT NOT NULL,
  action         TEXT NOT NULL,
  target         TEXT,
  metadata_json  TEXT,
  created_at     TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
);
CREATE INDEX idx_audit_log_workspace ON audit_log(workspace_id, id);
