-- =============================================================================
-- 014 · 成品细码单 (SQLite)
-- 与 014_finished_sheet.mysql.sql 口径一致，仅做方言适配。
--
-- 成品细码单 = 当天产出的卷号级明细（卷号/米数/公斤），用于出库校核与定稿版导出。
-- 结构：finished_sheet（单头）→ finished_sheet_section（栏段/品类）
--        → finished_sheet_roll（卷行，可挂发货组） + finished_ship_group（发货组，指定收货客户）。
-- 现阶段为独立单据；customer_color_id 预留后续关联生产单元（可空，不设级联）。
-- =============================================================================

-- 1. 细码单头
CREATE TABLE IF NOT EXISTS finished_sheet (
  id                INTEGER PRIMARY KEY AUTOINCREMENT,
  title             TEXT    NOT NULL,
  sheet_date        TEXT    NOT NULL,
  note              TEXT,
  density           NUMERIC NOT NULL DEFAULT 1.02,
  customer_color_id INTEGER,
  created_by        TEXT,
  created_at        TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at        TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE INDEX IF NOT EXISTS idx_fs_sheet_date ON finished_sheet (sheet_date);
CREATE INDEX IF NOT EXISTS idx_fs_title ON finished_sheet (title);

-- 2. 发货组（一张单内按收货客户分组；customer_id 可空 = 未指定）
CREATE TABLE IF NOT EXISTS finished_ship_group (
  id          INTEGER PRIMARY KEY AUTOINCREMENT,
  sheet_id    INTEGER NOT NULL,
  name        TEXT    NOT NULL,
  customer_id INTEGER,
  remark      TEXT,
  sort        INTEGER NOT NULL DEFAULT 0,
  created_at  TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at  TEXT NOT NULL DEFAULT (datetime('now')),
  FOREIGN KEY (sheet_id) REFERENCES finished_sheet (id) ON DELETE CASCADE
);
CREATE INDEX IF NOT EXISTS idx_fsg_sheet ON finished_ship_group (sheet_id);

-- 3. 栏段（品类；一段连续卷号）
CREATE TABLE IF NOT EXISTS finished_sheet_section (
  id           INTEGER PRIMARY KEY AUTOINCREMENT,
  sheet_id     INTEGER NOT NULL,
  name         TEXT    NOT NULL,
  section_date TEXT,
  sort         INTEGER NOT NULL DEFAULT 0,
  created_at   TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at   TEXT NOT NULL DEFAULT (datetime('now')),
  FOREIGN KEY (sheet_id) REFERENCES finished_sheet (id) ON DELETE CASCADE
);
CREATE INDEX IF NOT EXISTS idx_fss_sheet ON finished_sheet_section (sheet_id);

-- 4. 卷行（卷号/米数/公斤；is_void 作废不计合计；ship_group_id 归属发货组）
CREATE TABLE IF NOT EXISTS finished_sheet_roll (
  id            INTEGER PRIMARY KEY AUTOINCREMENT,
  section_id    INTEGER NOT NULL,
  roll_no       TEXT    NOT NULL,
  meters        NUMERIC,
  kilograms     NUMERIC,
  is_void       INTEGER NOT NULL DEFAULT 0,
  ship_group_id INTEGER,
  sort          INTEGER NOT NULL DEFAULT 0,
  created_at    TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at    TEXT NOT NULL DEFAULT (datetime('now')),
  FOREIGN KEY (section_id) REFERENCES finished_sheet_section (id) ON DELETE CASCADE
);
CREATE INDEX IF NOT EXISTS idx_fsr_section ON finished_sheet_roll (section_id);
CREATE INDEX IF NOT EXISTS idx_fsr_ship_group ON finished_sheet_roll (ship_group_id);
