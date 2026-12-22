-- People who reached each step of a flow, on the day (UTC) they first did. Adds up to
-- funnel_counts, and is kept as long. No user ids are stored here.

CREATE TABLE funnel_daily (
  workspace_id  TEXT NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE,
  placement     TEXT NOT NULL,
  day           TEXT NOT NULL,
  variant_id    TEXT NOT NULL,
  event         TEXT NOT NULL,
  -- Empty for steps that belong to the whole flow.
  screen_id     TEXT NOT NULL DEFAULT '',
  -- ios, android or other.
  platform      TEXT NOT NULL,
  users         INTEGER NOT NULL,
  PRIMARY KEY (workspace_id, placement, day, variant_id, event, screen_id, platform)
);

-- Days from before this table, as far back as raw events are kept. They don't say which platform
-- they came from. Events dated in the future (a phone with a wrong clock) are left out.
INSERT INTO funnel_daily (workspace_id, placement, day, variant_id, event, screen_id, platform, users)
SELECT workspace_id, placement, day, variant_id, event, screen_id, 'other', COUNT(*)
  FROM (
    SELECT workspace_id, placement, variant_id, event, user_id,
           CASE event WHEN 'screen_viewed' THEN COALESCE(screen_id, '') ELSE '' END AS screen_id,
           date(MIN(occurred_at) / 1000, 'unixepoch') AS day
      FROM events
     WHERE event IN ('flow_started', 'flow_completed', 'screen_viewed')
     GROUP BY 1, 2, 3, 4, 5, 6
  )
 WHERE day <= date('now')
 GROUP BY 1, 2, 3, 4, 5, 6;
