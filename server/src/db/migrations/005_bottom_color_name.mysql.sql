-- =============================================================================
-- 005 · 底部改挂"客户+色名" (MySQL 8.x)
-- 底部坯布与色号体系无关：底部分配与扎染工单按"客户+色名（自由输入）"归集；
-- 复合工单手动选择底部扎染单配对。面部链路（生产单元）不变。
-- =============================================================================

-- 1. 分配明细重建：customer_color_id 改为可空（面部专用），底部用 customer_id + bottom_color_name
CREATE TABLE IF NOT EXISTS grey_allocation_new (
  id                BIGINT        NOT NULL AUTO_INCREMENT COMMENT '主键',
  grey_batch_id     BIGINT        NOT NULL COMMENT '白胚批次ID',
  customer_color_id BIGINT        DEFAULT NULL COMMENT '面部：生产单元ID（底部为 NULL）',
  customer_id       BIGINT        DEFAULT NULL COMMENT '底部：客户ID',
  bottom_color_name VARCHAR(128)  DEFAULT NULL COMMENT '底部：色名（自由输入）',
  component         VARCHAR(8)    NOT NULL DEFAULT 'face' COMMENT '组分 face面部 bottom底部',
  roll_count        INT           NOT NULL COMMENT '分配匹数',
  unit_weight       DECIMAL(12,4) NOT NULL DEFAULT 0 COMMENT '单匹重量快照(kg)',
  allocated_weight  DECIMAL(14,3) NOT NULL DEFAULT 0 COMMENT '分配重量(kg)',
  operator          VARCHAR(64)   DEFAULT NULL COMMENT '操作人',
  created_at        DATETIME      NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at        DATETIME      NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (id),
  KEY idx_alloc_batch (grey_batch_id),
  KEY idx_alloc_cc (customer_color_id),
  KEY idx_alloc_component (customer_color_id, component),
  KEY idx_alloc_bottom (customer_id, bottom_color_name),
  CONSTRAINT fk_alloc_batch FOREIGN KEY (grey_batch_id) REFERENCES grey_fabric_batch(id),
  CONSTRAINT fk_alloc_cc FOREIGN KEY (customer_color_id) REFERENCES customer_color(id),
  CONSTRAINT fk_alloc_customer FOREIGN KEY (customer_id) REFERENCES customer(id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COMMENT='白胚分配明细';

INSERT INTO grey_allocation_new
  (id, grey_batch_id, customer_color_id, customer_id, bottom_color_name, component, roll_count, unit_weight, allocated_weight, operator, created_at, updated_at)
SELECT ga.id, ga.grey_batch_id, ga.customer_color_id, cc.customer_id, NULL, ga.component, ga.roll_count, ga.unit_weight, ga.allocated_weight, ga.operator, ga.created_at, ga.updated_at
FROM grey_allocation ga
LEFT JOIN customer_color cc ON cc.id = ga.customer_color_id;

DROP TABLE grey_allocation;
RENAME TABLE grey_allocation_new TO grey_allocation;

-- 2. 扎染工单重建：挂接对象改为 客户 + 色名（唯一）
CREATE TABLE IF NOT EXISTS tiedye_order_new (
  id             BIGINT        NOT NULL AUTO_INCREMENT COMMENT '主键',
  order_no       VARCHAR(64)   NOT NULL COMMENT '工单号(ZR前缀)',
  customer_id    BIGINT        NOT NULL COMMENT '客户ID',
  color_name     VARCHAR(128)  NOT NULL COMMENT '色名（自由输入）',
  supplier       VARCHAR(128)  DEFAULT NULL COMMENT '扎染厂(供应商字典)',
  width          DECIMAL(10,2) DEFAULT NULL COMMENT '门幅(cm)',
  gram_weight    DECIMAL(10,2) DEFAULT NULL COMMENT '克重(g/m²)',
  input_weight   DECIMAL(14,3) NOT NULL DEFAULT 0 COMMENT '底部白胚归集重量(kg，自动快照)',
  output_weight  DECIMAL(14,3) NOT NULL DEFAULT 0 COMMENT '扎染后总重量(kg)',
  unit_price     DECIMAL(12,4) DEFAULT NULL COMMENT '扎染单价(元/kg，独立计价)',
  processing_fee DECIMAL(16,2) DEFAULT NULL COMMENT '扎染加工费(元)=单价×扎染后重量(后端计算)',
  loss_weight    DECIMAL(14,3) DEFAULT NULL COMMENT '扎染损耗重量(kg)',
  loss_rate      DECIMAL(8,4)  DEFAULT NULL COMMENT '扎染损耗率',
  tie_dye_date   DATE          DEFAULT NULL COMMENT '扎染日期',
  status         TINYINT       NOT NULL DEFAULT 0 COMMENT '0待扎染 1扎染中 2已扎染',
  remark         VARCHAR(255)  DEFAULT NULL COMMENT '备注',
  created_at     DATETIME      NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at     DATETIME      NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (id),
  UNIQUE KEY uk_tiedye_order_no (order_no),
  UNIQUE KEY uk_tiedye_customer_colorname (customer_id, color_name)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COMMENT='扎染工单（底部，客户+色名）';

INSERT INTO tiedye_order_new
  (id, order_no, customer_id, color_name, supplier, width, gram_weight, input_weight, output_weight, unit_price, processing_fee, loss_weight, loss_rate, tie_dye_date, status, remark, created_at, updated_at)
SELECT td.id, td.order_no, cc.customer_id, COALESCE(col.name, col.code, '未命名色名'),
       td.supplier, td.width, td.gram_weight, td.input_weight, td.output_weight,
       td.unit_price, td.processing_fee, td.loss_weight, td.loss_rate, td.tie_dye_date, td.status, td.remark, td.created_at, td.updated_at
FROM tiedye_order td
JOIN customer_color cc ON cc.id = td.customer_color_id
LEFT JOIN color_code col ON col.id = cc.color_code_id;

DROP TABLE tiedye_order;
RENAME TABLE tiedye_order_new TO tiedye_order;

-- 3. 重建损耗汇总视图：底部/扎染数据经复合工单关联的扎染单进入单元行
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
  COALESCE(td.input_weight, 0)            AS bottom_grey_weight,
  COALESCE(ga.face_weight, 0) + COALESCE(td.input_weight, 0) AS total_grey_weight,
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
  td.color_name                           AS tiedye_color_name,
  td.status                               AS tiedye_status,
  COALESCE(td.output_weight, 0)           AS tiedye_output_weight,
  CASE
    WHEN td.id IS NULL OR COALESCE(td.input_weight, 0) = 0 THEN NULL
    ELSE (COALESCE(td.input_weight, 0) - COALESCE(td.output_weight, 0)) / td.input_weight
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
         SUM(allocated_weight) AS face_weight,
         SUM(roll_count)       AS face_rolls
  FROM grey_allocation
  WHERE customer_color_id IS NOT NULL
  GROUP BY customer_color_id
) ga ON ga.customer_color_id = cc.id
LEFT JOIN brushing_order bo ON bo.customer_color_id = cc.id
LEFT JOIN dyeing_order do2 ON do2.customer_color_id = cc.id
LEFT JOIN composite_order co ON co.customer_color_id = cc.id
LEFT JOIN tiedye_order td ON td.id = co.tiedye_order_id;
