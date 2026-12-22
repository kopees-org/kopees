-- A/B tests between the published flows of a placement. `body` is the whole test as JSON
-- (see FlowTest in src/flowTests.ts): its flows, split, goal, and counts at the start and end.

CREATE TABLE flow_tests (
  workspace_id  TEXT NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE,
  id            TEXT NOT NULL,
  body          TEXT NOT NULL,
  PRIMARY KEY (workspace_id, id)
);
