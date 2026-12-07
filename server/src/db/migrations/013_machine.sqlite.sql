-- =============================================================================
-- 013 · 机台字典 (SQLite)
-- 与 013_machine.mysql.sql 口径一致，仅做方言适配。
-- 机台为内部资产：名称唯一（如"1#"），白胚批次可选挂机台（选填）。
-- =============================================================================

CREATE TABLE IF NOT EXISTS machine (
  id         INTEGER PRIMARY KEY AUTOINCREMENT,
  name       TEXT    NOT NULL,
  sort       INTEGER NOT NULL DEFAULT 0,
  status     INTEGER NOT NULL DEFAULT 1,
  remark     TEXT,
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE UNIQUE INDEX IF NOT EXISTS uk_machine_name ON machine (name);

-- 白胚批次来源机台（选填；NULL = 未指定机台）
ALTER TABLE grey_fabric_batch ADD COLUMN machine_id INTEGER;
