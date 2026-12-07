-- =============================================================================
-- 006 · 采购批次用途组分 (SQLite)
-- 与 006_batch_component.mysql.sql 口径一致。
-- =============================================================================

ALTER TABLE grey_fabric_batch ADD COLUMN component TEXT NOT NULL DEFAULT 'face';
CREATE INDEX IF NOT EXISTS idx_batch_component ON grey_fabric_batch (component);
