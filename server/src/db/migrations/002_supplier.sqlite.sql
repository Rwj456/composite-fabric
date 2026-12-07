-- =============================================================================
-- 002 · 供应商字典表 (SQLite)
-- 与 002_supplier.mysql.sql 口径一致，仅做方言适配。
-- =============================================================================

CREATE TABLE IF NOT EXISTS supplier (
  id         INTEGER PRIMARY KEY AUTOINCREMENT,
  name       TEXT    NOT NULL,
  contact    TEXT,
  phone      TEXT,
  status     INTEGER NOT NULL DEFAULT 1,
  remark     TEXT,
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE UNIQUE INDEX IF NOT EXISTS uk_supplier_name ON supplier (name);

-- 存量回填：历史坯布批次中出现过的供应商
INSERT OR IGNORE INTO supplier (name)
SELECT DISTINCT supplier FROM grey_fabric_batch
WHERE supplier IS NOT NULL AND supplier <> '';
