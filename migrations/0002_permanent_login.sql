-- 0002_permanent_login.sql
-- Permanent login link token for /u/:token (additive only).

ALTER TABLE users ADD COLUMN login_token TEXT;

CREATE UNIQUE INDEX IF NOT EXISTS idx_users_login_token ON users(login_token);
