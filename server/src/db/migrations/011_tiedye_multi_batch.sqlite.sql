-- =============================================================================
-- 011 · 扎染允许同客户+色名多张工单 (SQLite)
-- 分批送染场景：同一客户+色名可开多张扎染工单，库存按色名聚合；
-- 唯一索引降级为普通索引。
-- =============================================================================

DROP INDEX IF EXISTS uk_tiedye_customer_colorname;
CREATE INDEX IF NOT EXISTS idx_tiedye_customer_colorname ON tiedye_order (customer_id, color_name);
