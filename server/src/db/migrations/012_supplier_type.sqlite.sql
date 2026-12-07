-- =============================================================================
-- 012 · 供应商类型字典 (SQLite)
-- 与 012_supplier_type.mysql.sql 口径一致，仅做方言适配。
-- 设计：code 稳定用于业务绑定/过滤（改名不影响）；name 管理页可改。
-- =============================================================================

CREATE TABLE IF NOT EXISTS supplier_type (
  id         INTEGER PRIMARY KEY AUTOINCREMENT,
  code       TEXT    NOT NULL,
  name       TEXT    NOT NULL,
  sort       INTEGER NOT NULL DEFAULT 0,
  status     INTEGER NOT NULL DEFAULT 1,
  remark     TEXT,
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE UNIQUE INDEX IF NOT EXISTS uk_supplier_type_code ON supplier_type (code);

-- 内置五种业务类型
INSERT OR IGNORE INTO supplier_type (code, name, sort) VALUES
  ('grey',      '白胚厂', 1),
  ('dyeing',    '印染厂', 2),
  ('brushing',  '摇粒厂', 3),
  ('tiedye',    '扎染厂', 4),
  ('composite', '复合厂', 5);

-- 供应商挂单一类型（NULL = 未分类；按类型过滤的下拉天然排除未分类）
ALTER TABLE supplier ADD COLUMN supplier_type_id INTEGER;
