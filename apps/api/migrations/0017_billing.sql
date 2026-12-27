-- The paid plan of a workspace, copied from Stripe. Only used when the server has Stripe keys
-- (docs/adr/0003-billing.md). A workspace without a row, or without a plan, is on Free.
CREATE TABLE billing (
  workspace_id    TEXT PRIMARY KEY REFERENCES workspaces(id) ON DELETE CASCADE,
  customer_id     TEXT NOT NULL UNIQUE,
  subscription_id TEXT,
  -- pro or team, also after the subscription ended: `status` says whether it counts.
  plan            TEXT,
  interval        TEXT,
  -- Stripe's subscription status. NULL until there is a subscription.
  status          TEXT,
  -- When the paid period ends and the next one starts.
  period_end      TEXT,
  -- Set when the subscription is canceled and stops at that time.
  ends_at         TEXT,
  -- When Stripe was asked (ms), so an older answer never replaces a newer one.
  synced_at       INTEGER NOT NULL DEFAULT 0
);
