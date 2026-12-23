-- 0004_v2_upgrades.sql
-- Ghestam v2 additive schema upgrade (safe for existing production data).
-- Red line: additive only. No DROP, no data rewrite, no destructive ALTER.
-- Approved by: ghestam-owner (2026-12-21, Phase 1). Not yet applied remotely.

-- 1. Plans: support Sayadi checks, single commitments, and copyable payment/card info
ALTER TABLE plans ADD COLUMN plan_type TEXT NOT NULL DEFAULT 'installment'
  CHECK (plan_type IN ('installment', 'check', 'single'));
ALTER TABLE plans ADD COLUMN sayadi_id TEXT NOT NULL DEFAULT '';
ALTER TABLE plans ADD COLUMN recipient_name TEXT NOT NULL DEFAULT '';
ALTER TABLE plans ADD COLUMN payment_info TEXT NOT NULL DEFAULT '';

-- 2. Installments: payment receipt note / tracking code and Telegram photo file_id
ALTER TABLE installments ADD COLUMN receipt_note TEXT NOT NULL DEFAULT '';
ALTER TABLE installments ADD COLUMN receipt_file_id TEXT;

-- 3. Users: optional privacy PIN hash (PBKDF2-SHA256, per-user salt) and overdue reminder toggle
ALTER TABLE users ADD COLUMN pin_hash TEXT;
ALTER TABLE users ADD COLUMN overdue_reminder INTEGER NOT NULL DEFAULT 1;

-- 4. Shared / split plans (REST endpoints land in a later phase)
CREATE TABLE IF NOT EXISTS plan_shares (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  plan_id INTEGER NOT NULL,
  share_token TEXT NOT NULL UNIQUE,
  member_user_id INTEGER,
  member_label TEXT NOT NULL DEFAULT '',
  share_ratio REAL NOT NULL DEFAULT 0.5 CHECK (share_ratio >= 0 AND share_ratio <= 1),
  role TEXT NOT NULL DEFAULT 'viewer' CHECK (role IN ('viewer', 'editor')),
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  FOREIGN KEY (plan_id) REFERENCES plans(id) ON DELETE CASCADE,
  FOREIGN KEY (member_user_id) REFERENCES users(id) ON DELETE SET NULL
);

CREATE INDEX IF NOT EXISTS idx_plan_shares_plan_id ON plan_shares(plan_id);
CREATE INDEX IF NOT EXISTS idx_plan_shares_member ON plan_shares(member_user_id);
CREATE UNIQUE INDEX IF NOT EXISTS idx_plan_shares_plan_member ON plan_shares(plan_id, member_user_id) WHERE member_user_id IS NOT NULL;
