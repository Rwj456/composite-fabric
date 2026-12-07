-- =============================================================================
-- 004 · 面部/底部双组分生产链路 (MySQL 8.x)
-- 面部：白胚→印染→摇绒；底部：白胚→扎染；两线在复合环节汇合（双投入）。
-- 存量数据 component 默认 'face'，口径向后兼容。
-- =============================================================================

-- 1. 分配明细增加组分（面部/底部），存量默认面部
ALTER TABLE `grey_allocation`
  ADD COLUMN `component` VARCHAR(8) NOT NULL DEFAULT 'face' COMMENT '组分 face面部 bottom底部' AFTER `customer_color_id`,
  ADD INDEX `idx_alloc_component` (`customer_color_id`, `component`);

-- 2. 扎染工单（每生产单元唯一；流程同印染，另有损耗与按重量计价的加工费）
CREATE TABLE IF NOT EXISTS `tiedye_order` (
  `id`                BIGINT        NOT NULL AUTO_INCREMENT COMMENT '主键',
  `order_no`          VARCHAR(64)   NOT NULL COMMENT '工单号(ZR前缀)',
  `customer_color_id` BIGINT        NOT NULL COMMENT '生产单元(客户+色号)ID',
  `supplier`          VARCHAR(128)  DEFAULT NULL COMMENT '扎染厂(供应商字典)',
  `width`             DECIMAL(10,2) DEFAULT NULL COMMENT '门幅(cm)',
  `gram_weight`       DECIMAL(10,2) DEFAULT NULL COMMENT '克重(g/m²)',
  `input_weight`      DECIMAL(14,3) NOT NULL DEFAULT 0 COMMENT '底部白胚归集重量(kg，自动快照)',
  `output_weight`     DECIMAL(14,3) NOT NULL DEFAULT 0 COMMENT '扎染后总重量(kg)',
  `unit_price`        DECIMAL(12,4) DEFAULT NULL COMMENT '扎染单价(元/kg，独立计价)',
  `processing_fee`    DECIMAL(16,2) DEFAULT NULL COMMENT '扎染加工费(元)=单价×扎染后重量(后端计算)',
  `loss_weight`       DECIMAL(14,3) DEFAULT NULL COMMENT '扎染损耗重量(kg)=(底部白胚−扎染后)',
  `loss_rate`         DECIMAL(8,4)  DEFAULT NULL COMMENT '扎染损耗率',
  `tie_dye_date`      DATE          DEFAULT NULL COMMENT '扎染日期',
  `status`            TINYINT       NOT NULL DEFAULT 0 COMMENT '0待扎染 1扎染中 2已扎染',
  `remark`            VARCHAR(255)  DEFAULT NULL COMMENT '备注',
  `created_at`        DATETIME      NOT NULL DEFAULT CURRENT_TIMESTAMP,
  `updated_at`        DATETIME      NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`),
  UNIQUE KEY `uk_tiedye_order_no` (`order_no`),
  UNIQUE KEY `uk_tiedye_cc` (`customer_color_id`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COMMENT='扎染工单（底部）';

-- 3. 复合工单：底部投入快照 + 关联扎染工单（计价改为按米数：加工费 = 米数 × 单价(元/m)）
ALTER TABLE `composite_order`
  ADD COLUMN `bottom_input_weight` DECIMAL(14,3) NOT NULL DEFAULT 0 COMMENT '底部扎染后重量快照(kg)' AFTER `input_weight`,
  ADD COLUMN `tiedye_order_id` BIGINT DEFAULT NULL COMMENT '关联扎染工单ID' AFTER `bottom_input_weight`;

ALTER TABLE `composite_order`
  ADD INDEX `idx_composite_tiedye` (`tiedye_order_id`);

-- 4. 重建损耗汇总视图：面部/底部白胚拆分 + 扎染口径 + 复合双投入分母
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
  COALESCE(ga.face_weight, 0)             AS grey_weight,
  COALESCE(ga.bottom_weight, 0)           AS bottom_grey_weight,
  COALESCE(ga.face_weight, 0) + COALESCE(ga.bottom_weight, 0) AS total_grey_weight,
  COALESCE(bo.output_weight, 0)           AS brush_weight,
  COALESCE(ga.face_weight, 0) - COALESCE(bo.output_weight, 0) AS loss_weight,
  CASE
    WHEN COALESCE(ga.face_weight, 0) = 0 THEN NULL
    ELSE (COALESCE(ga.face_weight, 0) - COALESCE(bo.output_weight, 0)) / ga.face_weight
  END                                     AS loss_rate,
  COALESCE(ga.face_rolls, 0)              AS grey_roll_count,
  do2.id                                  AS dyeing_order_id,
  do2.order_no                            AS dyeing_order_no,
  do2.status                              AS dyeing_status,
  bo.id                                   AS brushing_order_id,
  bo.order_no                             AS brushing_order_no,
  bo.status                               AS brushing_status,
  td.id                                   AS tiedye_order_id,
  td.order_no                             AS tiedye_order_no,
  td.status                               AS tiedye_status,
  COALESCE(td.output_weight, 0)           AS tiedye_output_weight,
  CASE
    WHEN COALESCE(ga.bottom_weight, 0) = 0 THEN NULL
    ELSE (COALESCE(ga.bottom_weight, 0) - COALESCE(td.output_weight, 0)) / ga.bottom_weight
  END                                     AS tiedye_loss_rate,
  COALESCE(co.output_weight, 0)           AS composite_weight,
  CASE
    WHEN co.id IS NULL THEN NULL
    ELSE (COALESCE(bo.output_weight, 0) + COALESCE(td.output_weight, 0)) - COALESCE(co.output_weight, 0)
  END                                     AS composite_loss_weight,
  CASE
    WHEN co.id IS NULL
      OR (COALESCE(bo.output_weight, 0) + COALESCE(td.output_weight, 0)) = 0 THEN NULL
    ELSE ((COALESCE(bo.output_weight, 0) + COALESCE(td.output_weight, 0)) - COALESCE(co.output_weight, 0))
         / (COALESCE(bo.output_weight, 0) + COALESCE(td.output_weight, 0))
  END                                     AS composite_loss_rate,
  co.id                                   AS composite_order_id,
  co.order_no                             AS composite_order_no,
  co.status                               AS composite_status,
  co.meter_count                          AS composite_meter_count,
  co.processing_fee                       AS composite_processing_fee,
  co.material_cost                        AS composite_material_cost
FROM customer_color cc
JOIN customer   c   ON c.id = cc.customer_id
JOIN color_code col ON col.id = cc.color_code_id
LEFT JOIN (
  SELECT customer_color_id,
         SUM(CASE WHEN component = 'bottom' THEN 0 ELSE allocated_weight END) AS face_weight,
         SUM(CASE WHEN component = 'bottom' THEN 0 ELSE roll_count END)       AS face_rolls,
         SUM(CASE WHEN component = 'bottom' THEN allocated_weight ELSE 0 END) AS bottom_weight
  FROM grey_allocation GROUP BY customer_color_id
) ga ON ga.customer_color_id = cc.id
LEFT JOIN brushing_order bo ON bo.customer_color_id = cc.id
LEFT JOIN dyeing_order do2 ON do2.customer_color_id = cc.id
LEFT JOIN tiedye_order td ON td.customer_color_id = cc.id
LEFT JOIN composite_order co ON co.customer_color_id = cc.id;
