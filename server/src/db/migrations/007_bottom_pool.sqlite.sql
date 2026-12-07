-- =============================================================================
-- 007 · 底部总量池分配 (SQLite)
-- 与 007_bottom_pool.mysql.sql 口径一致。SQLite 需重建表使 grey_batch_id 可空。
-- =============================================================================

-- 先删除引用了待重建表的视图（SQLite 事务中先删表会触发 schema 解析错误）
DROP VIEW IF EXISTS v_production_loss;

CREATE TABLE grey_allocation_new (
  id                INTEGER PRIMARY KEY AUTOINCREMENT,
  grey_batch_id     INTEGER,
  customer_color_id INTEGER,
  customer_id       INTEGER,
  bottom_color_name TEXT,
  component         TEXT    NOT NULL DEFAULT 'face',
  roll_count        INTEGER NOT NULL,
  unit_weight       NUMERIC NOT NULL DEFAULT 0,
  allocated_weight  NUMERIC NOT NULL DEFAULT 0,
  operator          TEXT,
  created_at        TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at        TEXT NOT NULL DEFAULT (datetime('now')),
  FOREIGN KEY (grey_batch_id) REFERENCES grey_fabric_batch(id),
  FOREIGN KEY (customer_color_id) REFERENCES customer_color(id),
  FOREIGN KEY (customer_id) REFERENCES customer(id)
);

INSERT INTO grey_allocation_new
  (id, grey_batch_id, customer_color_id, customer_id, bottom_color_name, component, roll_count, unit_weight, allocated_weight, operator, created_at, updated_at)
SELECT id, grey_batch_id, customer_color_id, customer_id, bottom_color_name, component, roll_count, unit_weight, allocated_weight, operator, created_at, updated_at
FROM grey_allocation;

DROP TABLE grey_allocation;
ALTER TABLE grey_allocation_new RENAME TO grey_allocation;
CREATE INDEX idx_alloc_batch ON grey_allocation (grey_batch_id);
CREATE INDEX idx_alloc_cc ON grey_allocation (customer_color_id);
CREATE INDEX idx_alloc_component ON grey_allocation (customer_color_id, component);
CREATE INDEX idx_alloc_bottom ON grey_allocation (customer_id, bottom_color_name);

-- 重建损耗汇总视图（定义与 005 一致：底部/扎染数据经复合工单关联的扎染单进入单元行）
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
