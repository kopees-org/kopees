-- The workspace's brand assets: which uploaded pictures are its logo, app icon, icons and images.
-- The pictures themselves are files (src/files.ts). All flows of the workspace share them.
CREATE TABLE IF NOT EXISTS brand_assets (
  workspace_id TEXT NOT NULL,
  -- The file's name, `<hash>.<extension>`.
  file TEXT NOT NULL,
  role TEXT NOT NULL,
  name TEXT NOT NULL,
  note TEXT NOT NULL,
  width INTEGER,
  height INTEGER,
  added_at TEXT NOT NULL,
  PRIMARY KEY (workspace_id, file)
);
