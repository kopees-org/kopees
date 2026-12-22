-- Traffic shares can differ by platform. NULL on every variant of a placement: that platform
-- uses the shared `weight`. Otherwise these are the platform's own shares (NULL counts as 0).

ALTER TABLE placement_variants ADD COLUMN ios_weight INTEGER CHECK (ios_weight BETWEEN 0 AND 100);
ALTER TABLE placement_variants ADD COLUMN android_weight INTEGER CHECK (android_weight BETWEEN 0 AND 100);
