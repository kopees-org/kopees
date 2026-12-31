-- What a workspace's asset is besides its size, as JSON: the still picture of a video or an
-- animation, how long it is, and the name and weight of a font. See `AssetDetails` in src/brand.ts.
ALTER TABLE brand_assets ADD COLUMN details TEXT NOT NULL DEFAULT '{}';
