-- =============================================================================
-- 003 · 复合工单 (MySQL 8.x)
-- 打通 白胚→印染→摇绒→复合 生产链路：复合厂对摇绒后的面料进行复合加工。
-- 口径：投入 = 摇绒后重量（快照）；损耗率 = (摇绒后重量 − 复合后重量) ÷ 摇绒后重量。
-- =============================================================================

CREATE TABLE IF NOT EXISTS `composite_order` (
  `id`                BIGINT        NOT NULL AUTO_INCREMENT COMMENT '主键',
  `order_no`          VARCHAR(64)   NOT NULL COMMENT '工单号(FH前缀)',
  `customer_color_id` BIGINT        NOT NULL COMMENT '生产单元(客户+色号)ID',
  `brushing_order_id` BIGINT        DEFAULT NULL COMMENT '关联摇绒工单ID',
  `supplier`          VARCHAR(128)  DEFAULT NULL COMMENT '复合厂(供应商字典)',
  `process_type`      VARCHAR(32)   DEFAULT NULL COMMENT '复合工艺 flame火焰 glue胶水 oil油胶 other其他',
  `width`             DECIMAL(10,2) DEFAULT NULL COMMENT '门幅(cm)',
  `gram_weight`       DECIMAL(10,2) DEFAULT NULL COMMENT '克重(g/m²)',
  `meter_count`       DECIMAL(12,2) DEFAULT NULL COMMENT '复合后米数(m)',
  `output_weight`     DECIMAL(14,3) NOT NULL DEFAULT 0 COMMENT '复合后总重量(kg)',
  `input_weight`      DECIMAL(14,3) NOT NULL DEFAULT 0 COMMENT '摇绒后重量快照(kg，复合投入)',
  `unit_price`        DECIMAL(12,4) DEFAULT NULL COMMENT '复合单价(元/kg)',
  `processing_fee`    DECIMAL(16,2) DEFAULT NULL COMMENT '复合加工费(元)=单价×复合后重量(后端计算)',
  `material_cost`     DECIMAL(16,2) DEFAULT NULL COMMENT '胶水/辅料成本(元)',
  `loss_weight`       DECIMAL(14,3) DEFAULT NULL COMMENT '复合损耗重量(kg)',
  `loss_rate`         DECIMAL(8,4)  DEFAULT NULL COMMENT '复合损耗率(如0.0850=8.5%)',
  `composite_date`    DATE          DEFAULT NULL COMMENT '复合日期',
  `status`            TINYINT       NOT NULL DEFAULT 0 COMMENT '0待复合 1复合中 2已完成',
  `remark`            VARCHAR(255)  DEFAULT NULL COMMENT '备注',
  `created_at`        DATETIME      NOT NULL DEFAULT CURRENT_TIMESTAMP,
  `updated_at`        DATETIME      NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`),
  UNIQUE KEY `uk_composite_order_no` (`order_no`),
  UNIQUE KEY `uk_composite_cc` (`customer_color_id`),
  KEY `idx_composite_brushing` (`brushing_order_id`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COMMENT='复合工单';

-- 重建损耗汇总视图：追加复合口径（复合后重量 / 复合损耗 / 复合损耗率）
CREATE OR REPLACE VIEW `v_production_loss` AS
SELECT
  cc.id                                   AS customer_color_id,
  c.id                                    AS customer_id,
  c.name                                  AS customer_name,
  c.short_name                            AS customer_short_name,
  col.id                                  AS color_code_id,
  col.code                                AS color_code,
  col.name                                AS color_name,
  cc.status                               AS unit_status,
  cc.demand_remark                        AS demand_remark,
  COALESCE(ga.grey_weight, 0)             AS grey_weight,
  COALESCE(bo.output_weight, 0)           AS brush_weight,
  COALESCE(ga.grey_weight, 0) - COALESCE(bo.output_weight, 0) AS loss_weight,
  CASE
    WHEN COALESCE(ga.grey_weight, 0) = 0 THEN NULL
    ELSE (COALESCE(ga.grey_weight, 0) - COALESCE(bo.output_weight, 0)) / ga.grey_weight
  END                                     AS loss_rate,
  COALESCE(ga.grey_rolls, 0)              AS grey_roll_count,
  do2.id                                  AS dyeing_order_id,
  do2.order_no                            AS dyeing_order_no,
  do2.status                              AS dyeing_status,
  bo.id                                   AS brushing_order_id,
  bo.order_no                             AS brushing_order_no,
  bo.status                               AS brushing_status,
  COALESCE(co.output_weight, 0)           AS composite_weight,
  CASE
    WHEN co.id IS NULL THEN NULL
    ELSE COALESCE(bo.output_weight, 0) - COALESCE(co.output_weight, 0)
  END                                     AS composite_loss_weight,
  CASE
    WHEN co.id IS NULL OR COALESCE(bo.output_weight, 0) = 0 THEN NULL
    ELSE (COALESCE(bo.output_weight, 0) - COALESCE(co.output_weight, 0)) / bo.output_weight
  END                                     AS composite_loss_rate,
  co.id                                   AS composite_order_id,
  co.order_no                             AS composite_order_no,
  co.status                               AS composite_status
FROM customer_color cc
JOIN customer   c   ON c.id = cc.customer_id
JOIN color_code col ON col.id = cc.color_code_id
LEFT JOIN (
  SELECT customer_color_id, SUM(allocated_weight) AS grey_weight, SUM(roll_count) AS grey_rolls
  FROM grey_allocation GROUP BY customer_color_id
) ga ON ga.customer_color_id = cc.id
LEFT JOIN brushing_order bo ON bo.customer_color_id = cc.id
LEFT JOIN dyeing_order do2 ON do2.customer_color_id = cc.id
LEFT JOIN composite_order co ON co.customer_color_id = cc.id;
