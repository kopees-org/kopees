-- The version of the flow people had when they were counted, so results from before and after a
-- change can be told apart. Empty (NULL) for counts from before this, and 0 when it isn't known.
-- SQLite can't add a column to a primary key, so both tables are copied.

CREATE TABLE funnel_daily_next (
  workspace_id  TEXT NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE,
  placement     TEXT NOT NULL,
  day           TEXT NOT NULL,
  variant_id    TEXT NOT NULL,
  event         TEXT NOT NULL,
  -- Empty for steps that belong to the whole flow.
  screen_id     TEXT NOT NULL DEFAULT '',
  -- ios, android or other.
  platform      TEXT NOT NULL,
  app_version   TEXT NOT NULL DEFAULT '',
  flow_version  INTEGER,
  users         INTEGER NOT NULL,
  PRIMARY KEY (workspace_id, placement, day, variant_id, event, screen_id, platform, app_version, flow_version)
);

INSERT INTO funnel_daily_next (workspace_id, placement, day, variant_id, event, screen_id, platform, app_version, users)
SELECT workspace_id, placement, day, variant_id, event, screen_id, platform, app_version, users FROM funnel_daily;

DROP TABLE funnel_daily;
ALTER TABLE funnel_daily_next RENAME TO funnel_daily;

CREATE TABLE campaign_counts_next (
  workspace_id  TEXT NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE,
  campaign_id   TEXT NOT NULL,
  placement     TEXT NOT NULL,
  variant_id    TEXT NOT NULL,
  event         TEXT NOT NULL,
  -- Empty for steps that belong to the whole flow.
  screen_id     TEXT NOT NULL DEFAULT '',
  -- ios, android or other.
  platform      TEXT NOT NULL,
  flow_version  INTEGER,
  users         INTEGER NOT NULL,
  PRIMARY KEY (workspace_id, campaign_id, variant_id, event, screen_id, platform, flow_version)
);

INSERT INTO campaign_counts_next (workspace_id, campaign_id, placement, variant_id, event, screen_id, platform, users)
SELECT workspace_id, campaign_id, placement, variant_id, event, screen_id, platform, users FROM campaign_counts;

DROP TABLE campaign_counts;
ALTER TABLE campaign_counts_next RENAME TO campaign_counts;
