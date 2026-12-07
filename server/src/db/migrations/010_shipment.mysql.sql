-- =============================================================================
-- 010 · 复合产出匹数 + 装车登记 (MySQL 8.x)
-- 复合工单录入"复合后匹数"；装车（发货）每车一条登记，累计不得超复合产出匹数；
-- 成品库存 = 复合产出 − 已装车（按生产单元汇总，派生计算不入库）。
-- =============================================================================

ALTER TABLE `composite_order`
  ADD COLUMN `output_roll_count` INT NOT NULL DEFAULT 0 COMMENT '复合后匹数（产出，装车/库存基数）' AFTER `output_weight`;

CREATE TABLE IF NOT EXISTS `shipment` (
  `id`                 BIGINT       NOT NULL AUTO_INCREMENT COMMENT '主键',
  `composite_order_id` BIGINT       NOT NULL COMMENT '复合工单ID',
  `rolls`              INT          NOT NULL COMMENT '装车匹数',
  `weight`             DECIMAL(14,3) NOT NULL DEFAULT 0 COMMENT '装车重量(kg，手输)',
  `ship_date`          DATE         DEFAULT NULL COMMENT '装车日期',
  `remark`             VARCHAR(255) DEFAULT NULL COMMENT '备注',
  `created_at`         DATETIME     NOT NULL DEFAULT CURRENT_TIMESTAMP,
  `updated_at`         DATETIME     NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`),
  KEY `idx_shipment_composite` (`composite_order_id`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COMMENT='装车（发货）登记';
