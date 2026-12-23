-- Deleting a workspace closes it at once and erases it at `erase_at` (see src/erase.ts).
-- Until then an owner can restore it.
ALTER TABLE workspaces ADD COLUMN deleted_at TEXT;
ALTER TABLE workspaces ADD COLUMN erase_at TEXT;
CREATE INDEX idx_workspaces_erase ON workspaces(erase_at) WHERE erase_at IS NOT NULL;

-- Who belonged to a closed workspace. Its rows leave `memberships`, so every check for
-- access fails by itself, and come back when it's restored.
CREATE TABLE closed_memberships (
  workspace_id  TEXT NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE,
  user_id       TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  role          TEXT NOT NULL,
  created_at    TEXT NOT NULL,
  PRIMARY KEY (workspace_id, user_id)
);
CREATE INDEX idx_closed_memberships_user ON closed_memberships(user_id);
