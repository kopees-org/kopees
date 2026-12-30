-- Payments the server's admin marked as refunded (docs/ADMIN.md). The payments themselves stay in Stripe.
CREATE TABLE refunded_payments (
  -- Stripe's invoice id.
  payment_id       TEXT PRIMARY KEY,
  workspace_id     TEXT NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE,
  -- The subscription and the end of the period it paid for: until then, its price isn't revenue.
  -- NULL for a payment that wasn't for a whole period.
  subscription_id  TEXT,
  covers_until     TEXT,
  note             TEXT NOT NULL DEFAULT '',
  created_at       TEXT NOT NULL
);

CREATE INDEX idx_refunded_payments_workspace ON refunded_payments (workspace_id);
