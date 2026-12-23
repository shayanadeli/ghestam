-- 0003_theme_preferences.sql
-- User-selectable theme palette and color mode (additive only).

ALTER TABLE users ADD COLUMN theme TEXT NOT NULL DEFAULT 'navy';
ALTER TABLE users ADD COLUMN color_mode TEXT NOT NULL DEFAULT 'auto';
