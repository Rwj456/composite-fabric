-- =============================================================================
-- 002 · 供应商字典表 (MySQL 8.x)
-- 供应商从"坯布批次上的自由文本"升级为正式字典；历史批次中的供应商名回填入表。
-- =============================================================================

CREATE TABLE IF NOT EXISTS `supplier` (
  `id`         BIGINT       NOT NULL AUTO_INCREMENT COMMENT '主键',
  `name`       VARCHAR(128) NOT NULL COMMENT '供应商名称',
  `contact`    VARCHAR(64)  DEFAULT NULL COMMENT '联系人',
  `phone`      VARCHAR(32)  DEFAULT NULL COMMENT '联系电话',
  `status`     TINYINT      NOT NULL DEFAULT 1 COMMENT '状态 1启用 0停用',
  `remark`     VARCHAR(255) DEFAULT NULL COMMENT '备注',
  `created_at` DATETIME     NOT NULL DEFAULT CURRENT_TIMESTAMP,
  `updated_at` DATETIME     NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`),
  UNIQUE KEY `uk_supplier_name` (`name`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COMMENT='供应商字典';

-- 存量回填：历史坯布批次中出现过的供应商
INSERT IGNORE INTO `supplier` (`name`)
SELECT DISTINCT `supplier` FROM `grey_fabric_batch`
WHERE `supplier` IS NOT NULL AND `supplier` <> '';
