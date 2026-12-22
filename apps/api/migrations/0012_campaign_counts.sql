-- People who reached each step of a flow because of a campaign, each counted once per campaign.
-- Kept like funnel_counts, which still counts everyone. No user ids are stored here.

CREATE TABLE campaign_counts (
  workspace_id  TEXT NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE,
  campaign_id   TEXT NOT NULL,
  placement     TEXT NOT NULL,
  variant_id    TEXT NOT NULL,
  event         TEXT NOT NULL,
  -- Empty for steps that belong to the whole flow.
  screen_id     TEXT NOT NULL DEFAULT '',
  -- ios, android or other.
  platform      TEXT NOT NULL,
  users         INTEGER NOT NULL,
  PRIMARY KEY (workspace_id, campaign_id, variant_id, event, screen_id, platform)
);

-- The campaign that gave the person the flow, if one did.
ALTER TABLE events ADD COLUMN campaign_id TEXT;
