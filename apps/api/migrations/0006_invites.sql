-- Workspace invites by email. Only a hash of the link's token is stored, like API keys.
-- Rows stay after an invite is accepted or revoked: they are the history, and the daily
-- limit counts them.
CREATE TABLE IF NOT EXISTS invites (
  id            TEXT PRIMARY KEY,
  workspace_id  TEXT NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE,
  email         TEXT NOT NULL,
  role          TEXT NOT NULL CHECK (role IN ('admin', 'member')),
  token_hash    TEXT NOT NULL UNIQUE,
  invited_by    TEXT REFERENCES users(id) ON DELETE SET NULL,
  created_at    TEXT NOT NULL,
  expires_at    TEXT NOT NULL,
  accepted_at   TEXT,
  accepted_by   TEXT REFERENCES users(id) ON DELETE SET NULL,
  revoked_at    TEXT
);
CREATE INDEX IF NOT EXISTS idx_invites_workspace ON invites(workspace_id, created_at);
