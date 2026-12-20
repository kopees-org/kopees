-- SDK installs: one row per (placement, SDK version, platform, app version) that has
-- talked to this workspace. Powers Studio's live "is my app connected?" check.
--
-- No personal data: no user ids, device ids or IP addresses. Rows are aggregates of
-- every device that shares the same SDK, platform and app version.

CREATE TABLE sdk_installs (
  workspace_id   TEXT NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE,
  install_key    TEXT NOT NULL,
  placement      TEXT NOT NULL,
  sdk            TEXT NOT NULL,
  platform       TEXT NOT NULL,
  os_version     TEXT,
  app_version    TEXT,
  key_prefix     TEXT,
  first_seen_at  TEXT NOT NULL,
  last_seen_at   TEXT NOT NULL,
  last_fetch_at  TEXT,
  last_event_at  TEXT,
  last_status    INTEGER,
  flow_version   INTEGER,
  variant_id     TEXT,
  PRIMARY KEY (workspace_id, install_key)
);
CREATE INDEX idx_sdk_installs_recent ON sdk_installs(workspace_id, last_seen_at);
