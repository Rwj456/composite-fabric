-- =============================================================================
-- 009 · 移除扎染损耗口径 (SQLite)
-- 与 009_no_tiedye_loss.mysql.sql 口径一致。
-- =============================================================================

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
  co.tiedye_order_id                      AS tiedye_order_id,
  NULL                                    AS tiedye_order_no,
  co.bottom_color_name                    AS tiedye_color_name,
  NULL                                    AS tiedye_status,
  COALESCE(td.output_weight, 0)           AS tiedye_output_weight,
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
LEFT JOIN (
  SELECT customer_id, color_name,
         SUM(input_weight)  AS input_weight,
         SUM(output_weight) AS output_weight
  FROM tiedye_order
  GROUP BY customer_id, color_name
) td ON td.customer_id = cc.customer_id AND td.color_name = co.bottom_color_name;
