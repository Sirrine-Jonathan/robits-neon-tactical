-- Pattern style: scale slider (-50..50, 0 = default) and
-- background/foreground colors for preset patterns and Solid.
ALTER TABLE users ADD COLUMN IF NOT EXISTS pattern_scale integer;
ALTER TABLE users ADD COLUMN IF NOT EXISTS pattern_bg text;
ALTER TABLE users ADD COLUMN IF NOT EXISTS pattern_fg text;
