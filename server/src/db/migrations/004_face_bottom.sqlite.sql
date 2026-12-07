-- =============================================================================
-- 004 · 面部/底部双组分生产链路 (SQLite)
-- 与 004_face_bottom.mysql.sql 口径一致，仅做方言适配。
-- =============================================================================

-- 1. 分配明细增加组分（面部/底部），存量默认面部
ALTER TABLE grey_allocation ADD COLUMN component TEXT NOT NULL DEFAULT 'face';
CREATE INDEX IF NOT EXISTS idx_alloc_component ON grey_allocation (customer_color_id, component);

-- 2. 扎染工单（每生产单元唯一；流程同印染，另有损耗与按重量计价的加工费）
CREATE TABLE IF NOT EXISTS tiedye_order (
  id                INTEGER PRIMARY KEY AUTOINCREMENT,
  order_no          TEXT    NOT NULL,
  customer_color_id INTEGER NOT NULL,
  supplier          TEXT,
  width             NUMERIC,
  gram_weight       NUMERIC,
  input_weight      NUMERIC NOT NULL DEFAULT 0,
  output_weight     NUMERIC NOT NULL DEFAULT 0,
  unit_price        NUMERIC,
  processing_fee    NUMERIC,
  loss_weight       NUMERIC,
  loss_rate         NUMERIC,
  tie_dye_date      TEXT,
  status            INTEGER NOT NULL DEFAULT 0,
  remark            TEXT,
  created_at        TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at        TEXT NOT NULL DEFAULT (datetime('now')),
  FOREIGN KEY (customer_color_id) REFERENCES customer_color(id)
);
CREATE UNIQUE INDEX IF NOT EXISTS uk_tiedye_order_no ON tiedye_order (order_no);
CREATE UNIQUE INDEX IF NOT EXISTS uk_tiedye_cc ON tiedye_order (customer_color_id);

-- 3. 复合工单：底部投入快照 + 关联扎染工单（计价改为按米数：加工费 = 米数 × 单价(元/m)）
ALTER TABLE composite_order ADD COLUMN bottom_input_weight NUMERIC NOT NULL DEFAULT 0;
ALTER TABLE composite_order ADD COLUMN tiedye_order_id INTEGER;
CREATE INDEX IF NOT EXISTS idx_composite_tiedye ON composite_order (tiedye_order_id);

-- 4. 重建损耗汇总视图：面部/底部白胚拆分 + 扎染口径 + 复合双投入分母
DROP VIEW IF EXISTS v_production_loss;
CREATE VIEW v_production_loss AS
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
