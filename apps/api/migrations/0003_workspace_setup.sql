-- First-run setup: what the owner told us about their app, and when setup finished.
-- A NULL onboarded_at makes Studio show the setup screen to the workspace's owner.
ALTER TABLE workspaces ADD COLUMN setup_json TEXT;
ALTER TABLE workspaces ADD COLUMN onboarded_at TEXT;

-- The shared demo workspace never needs setup.
UPDATE workspaces SET onboarded_at = created_at WHERE id = 'default';
