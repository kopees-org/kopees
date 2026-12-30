-- The server's admin (docs/ADMIN.md): plans given for free, and switches for the whole server.

-- A plan someone doesn't pay for, until a date. A bigger plan from Stripe wins (src/billing/index.ts).
CREATE TABLE plan_grants (
  workspace_id  TEXT PRIMARY KEY REFERENCES workspaces(id) ON DELETE CASCADE,
  plan          TEXT NOT NULL CHECK (plan IN ('pro', 'team')),
  until         TEXT NOT NULL,
  note          TEXT NOT NULL DEFAULT '',
  created_at    TEXT NOT NULL
);

-- `ai_paused` = '1': Studio's AI agent takes no new messages, in any workspace.
CREATE TABLE platform_settings (
  key    TEXT PRIMARY KEY,
  value  TEXT NOT NULL
);
