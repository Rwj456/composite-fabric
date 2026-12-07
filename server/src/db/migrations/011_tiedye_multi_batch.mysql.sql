-- =============================================================================
-- 011 · 扎染允许同客户+色名多张工单 (MySQL 8.x)
-- 分批送染场景：同一客户+色名可开多张扎染工单，库存按色名聚合；
-- 唯一索引降级为普通索引。
-- =============================================================================

ALTER TABLE `tiedye_order`
  DROP INDEX `uk_tiedye_customer_colorname`,
  ADD INDEX `idx_tiedye_customer_colorname` (`customer_id`, `color_name`);
