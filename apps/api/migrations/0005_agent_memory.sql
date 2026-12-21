-- Studio AI agent memory: the files Claude keeps under /memories, one set per workspace
-- (Claude's memory tool). Notes like the app's audience, brand voice and decisions to keep.
CREATE TABLE IF NOT EXISTS agent_memory (
  workspace_id TEXT NOT NULL,
  path TEXT NOT NULL,
  content TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  PRIMARY KEY (workspace_id, path)
);
