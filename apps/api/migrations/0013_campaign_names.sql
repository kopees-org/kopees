-- A campaign is a placement with a name. A placement without a row gets a name made from its key.
-- A row can come before anything is published there.

CREATE TABLE campaigns (
  workspace_id  TEXT NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE,
  placement     TEXT NOT NULL,
  name          TEXT NOT NULL,
  PRIMARY KEY (workspace_id, placement)
);

-- One flow used on several placements. Its draft publishes to the home variant, and every
-- linked variant gets the same version.

CREATE TABLE flow_links (
  workspace_id     TEXT NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE,
  placement        TEXT NOT NULL,
  variant_id       TEXT NOT NULL,
  home_placement   TEXT NOT NULL,
  home_variant_id  TEXT NOT NULL,
  PRIMARY KEY (workspace_id, placement, variant_id)
);
