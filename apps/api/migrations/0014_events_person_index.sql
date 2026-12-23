-- Has this person already reached this step? Asked for every event that arrives. The old index
-- had the screen before the person, so the check read every earlier event of the step.
CREATE INDEX idx_events_person ON events(workspace_id, placement, variant_id, event, user_id, screen_id);
DROP INDEX idx_events_funnel;
