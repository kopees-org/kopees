-- The running campaigns of a placement, in order, as apps need them (CampaignRule[] in
-- @kopees/core). Everything else about a campaign is in flow_tests.

CREATE TABLE placement_campaigns (
  workspace_id  TEXT NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE,
  placement     TEXT NOT NULL,
  rules_json    TEXT NOT NULL,
  PRIMARY KEY (workspace_id, placement)
);
