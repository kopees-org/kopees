-- People who reached each step of a flow, each counted once. Kept when raw events are pruned,
-- so a flow that stopped being live keeps its results. No user ids are stored here.

CREATE TABLE funnel_counts (
  workspace_id  TEXT NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE,
  placement     TEXT NOT NULL,
  variant_id    TEXT NOT NULL,
  event         TEXT NOT NULL,
  -- Empty for steps that belong to the whole flow.
  screen_id     TEXT NOT NULL DEFAULT '',
  -- ios, android or other.
  platform      TEXT NOT NULL,
  users         INTEGER NOT NULL,
  PRIMARY KEY (workspace_id, placement, variant_id, event, screen_id, platform)
);

-- Existing events don't say which platform they came from.
INSERT INTO funnel_counts (workspace_id, placement, variant_id, event, screen_id, platform, users)
SELECT workspace_id, placement, variant_id, event,
       CASE event WHEN 'screen_viewed' THEN COALESCE(screen_id, '') ELSE '' END, 'other', COUNT(DISTINCT user_id)
  FROM events
 WHERE event IN ('flow_started', 'flow_completed', 'screen_viewed')
 GROUP BY 1, 2, 3, 4, 5;
