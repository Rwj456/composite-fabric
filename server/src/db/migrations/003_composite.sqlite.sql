-- =============================================================================
-- 003 · 复合工单 (SQLite)
-- 与 003_composite.mysql.sql 口径一致，仅做方言适配。
-- =============================================================================

CREATE TABLE IF NOT EXISTS composite_order (
  id                INTEGER PRIMARY KEY AUTOINCREMENT,
  order_no          TEXT    NOT NULL,
  customer_color_id INTEGER NOT NULL,
  brushing_order_id INTEGER,
  supplier          TEXT,
  process_type      TEXT,
  width             NUMERIC,
  gram_weight       NUMERIC,
  meter_count       NUMERIC,
  output_weight     NUMERIC NOT NULL DEFAULT 0,
  input_weight      NUMERIC NOT NULL DEFAULT 0,
  unit_price        NUMERIC,
  processing_fee    NUMERIC,
  material_cost     NUMERIC,
  loss_weight       NUMERIC,
  loss_rate         NUMERIC,
  composite_date    TEXT,
  status            INTEGER NOT NULL DEFAULT 0,
  remark            TEXT,
  created_at        TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at        TEXT NOT NULL DEFAULT (datetime('now')),
  FOREIGN KEY (customer_color_id) REFERENCES customer_color(id),
  FOREIGN KEY (brushing_order_id) REFERENCES brushing_order(id)
);
CREATE UNIQUE INDEX IF NOT EXISTS uk_composite_order_no ON composite_order (order_no);
CREATE UNIQUE INDEX IF NOT EXISTS uk_composite_cc ON composite_order (customer_color_id);
CREATE INDEX IF NOT EXISTS idx_composite_brushing ON composite_order (brushing_order_id);

-- 重建损耗汇总视图：追加复合口径（复合后重量 / 复合损耗 / 复合损耗率）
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
