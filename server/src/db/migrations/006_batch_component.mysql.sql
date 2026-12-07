-- =============================================================================
-- 006 · 采购批次用途组分 (MySQL 8.x)
-- 白胚采购区分面部/底部：面部按"单匹重量=总重量÷匹数"分配；
-- 底部不记单匹重量，分配按"匹数+分配重量"直接录入。存量批次默认面部。
-- =============================================================================

ALTER TABLE `grey_fabric_batch`
  ADD COLUMN `component` VARCHAR(8) NOT NULL DEFAULT 'face' COMMENT '用途 face面部 bottom底部' AFTER `supplier`,
  ADD INDEX `idx_batch_component` (`component`);
