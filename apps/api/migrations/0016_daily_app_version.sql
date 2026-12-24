-- The app version people had when they were counted, so results can be compared between releases.
-- Empty for apps that don't send one, and for days from before this. SQLite can't add a column
-- to a primary key, so the table is copied.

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
  users         INTEGER NOT NULL,
  PRIMARY KEY (workspace_id, placement, day, variant_id, event, screen_id, platform, app_version)
);

INSERT INTO funnel_daily_next (workspace_id, placement, day, variant_id, event, screen_id, platform, users)
SELECT workspace_id, placement, day, variant_id, event, screen_id, platform, users FROM funnel_daily;

DROP TABLE funnel_daily;
ALTER TABLE funnel_daily_next RENAME TO funnel_daily;
