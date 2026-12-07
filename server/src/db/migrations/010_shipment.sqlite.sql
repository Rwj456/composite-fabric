-- =============================================================================
-- 010 · 复合产出匹数 + 装车登记 (SQLite)
-- 与 010_shipment.mysql.sql 口径一致。
-- =============================================================================

ALTER TABLE composite_order ADD COLUMN output_roll_count INTEGER NOT NULL DEFAULT 0;

CREATE TABLE IF NOT EXISTS shipment (
  id                 INTEGER PRIMARY KEY AUTOINCREMENT,
  composite_order_id INTEGER NOT NULL,
  rolls              INTEGER NOT NULL,
  weight             NUMERIC NOT NULL DEFAULT 0,
  ship_date          TEXT,
  remark             TEXT,
  created_at         TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at         TEXT NOT NULL DEFAULT (datetime('now')),
  FOREIGN KEY (composite_order_id) REFERENCES composite_order(id)
);
CREATE INDEX IF NOT EXISTS idx_shipment_composite ON shipment (composite_order_id);
