-- Studio AI agent: turns and tokens per workspace per UTC day (the daily limit counts turns).
CREATE TABLE IF NOT EXISTS agent_usage (
  workspace_id TEXT NOT NULL,
  day TEXT NOT NULL,
  turns INTEGER NOT NULL DEFAULT 0,
  input_tokens INTEGER NOT NULL DEFAULT 0,
  output_tokens INTEGER NOT NULL DEFAULT 0,
  PRIMARY KEY (workspace_id, day)
);
