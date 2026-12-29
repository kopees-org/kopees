-- Conversations with the Studio AI agent, one row per chat. Everyone in the workspace sees them,
-- grouped by the flow (draft) they are about. `turns_json` is what Studio shows; files that were
-- attached to a message are not in it, only their names.
CREATE TABLE IF NOT EXISTS agent_chats (
  workspace_id TEXT NOT NULL,
  id TEXT NOT NULL,
  draft_id TEXT NOT NULL,
  title TEXT NOT NULL,
  turns_json TEXT NOT NULL,
  turn_count INTEGER NOT NULL,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  PRIMARY KEY (workspace_id, id)
);
CREATE INDEX IF NOT EXISTS agent_chats_by_flow ON agent_chats (workspace_id, draft_id, updated_at);
