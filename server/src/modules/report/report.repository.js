/**
 * 报表仓储层：损耗汇总（按生产单元 / 客户 / 色号三种口径）。
 * 汇总全部在 SQL 完成，避免 N+1。
 */
import { getDb } from '../../db/index.js';

export const reportRepository = {
  /** 按生产单元（客户+色号） */
  async lossByUnit({ customerId, colorCodeId, keyword, hasBrushing }) {
    const db = getDb();
    const where = [];
    const params = [];
    if (customerId) { where.push('v.customer_id = ?'); params.push(Number(customerId)); }
    if (colorCodeId) { where.push('v.color_code_id = ?'); params.push(Number(colorCodeId)); }
    if (keyword) {
      where.push('(v.customer_name LIKE ? OR v.color_code LIKE ?)');
      const kw = `%${keyword}%`;
      params.push(kw, kw);
    }
    if (hasBrushing === 'true') where.push('v.brush_weight > 0');
    const whereSql = where.length ? `WHERE ${where.join(' AND ')}` : '';
    return db.query(`SELECT v.* FROM v_production_loss v ${whereSql} ORDER BY v.loss_rate DESC, v.customer_color_id`, params);
  },

  /** 按客户汇总 */
  async lossByCustomer({ customerId, colorCodeId, keyword }) {
    const db = getDb();
    const where = [];
    const params = [];
    if (customerId) { where.push('v.customer_id = ?'); params.push(Number(customerId)); }
    if (colorCodeId) { where.push('v.color_code_id = ?'); params.push(Number(colorCodeId)); }
    if (keyword) { where.push('v.customer_name LIKE ?'); params.push(`%${keyword}%`); }
    const whereSql = where.length ? `WHERE ${where.join(' AND ')}` : '';
    return db.query(
      `SELECT v.customer_id, v.customer_name, v.customer_short_name,
              COUNT(*) AS unit_count,
              SUM(v.grey_weight)  AS grey_weight,
              SUM(v.bottom_grey_weight) AS bottom_grey_weight,
              SUM(v.brush_weight) AS brush_weight,
              SUM(v.tiedye_output_weight) AS tiedye_output_weight,
              SUM(v.composite_weight) AS composite_weight,
              SUM(COALESCE(v.composite_loss_weight, 0)) AS composite_loss_weight,
              SUM(v.grey_weight) - SUM(v.brush_weight) AS loss_weight,
              CASE WHEN SUM(v.grey_weight) = 0 THEN NULL
                   ELSE (SUM(v.grey_weight) - SUM(v.brush_weight)) / SUM(v.grey_weight) END AS loss_rate,
              CASE WHEN SUM(v.composite_weight) = 0
                    OR (SUM(v.brush_weight) + SUM(v.tiedye_output_weight)) = 0 THEN NULL
                   ELSE (SUM(v.brush_weight) + SUM(v.tiedye_output_weight) - SUM(v.composite_weight))
                        / (SUM(v.brush_weight) + SUM(v.tiedye_output_weight)) END AS composite_loss_rate
       FROM v_production_loss v ${whereSql}
       GROUP BY v.customer_id, v.customer_name, v.customer_short_name
       ORDER BY loss_rate DESC`,
      params
    );
  },

  /** 按色号汇总（色号可多客户共用，各客户独立统计后求和） */
  async lossByColor({ customerId, colorCodeId, keyword }) {
    const db = getDb();
    const where = [];
    const params = [];
    if (customerId) { where.push('v.customer_id = ?'); params.push(Number(customerId)); }
    if (colorCodeId) { where.push('v.color_code_id = ?'); params.push(Number(colorCodeId)); }
    if (keyword) { where.push('(v.color_code LIKE ? OR v.color_name LIKE ?)'); const kw = `%${keyword}%`; params.push(kw, kw); }
    const whereSql = where.length ? `WHERE ${where.join(' AND ')}` : '';
    return db.query(
      `SELECT v.color_code_id, v.color_code, v.color_name,
              COUNT(*) AS unit_count,
              SUM(v.grey_weight)  AS grey_weight,
              SUM(v.bottom_grey_weight) AS bottom_grey_weight,
              SUM(v.brush_weight) AS brush_weight,
              SUM(v.tiedye_output_weight) AS tiedye_output_weight,
              SUM(v.composite_weight) AS composite_weight,
              SUM(COALESCE(v.composite_loss_weight, 0)) AS composite_loss_weight,
              SUM(v.grey_weight) - SUM(v.brush_weight) AS loss_weight,
              CASE WHEN SUM(v.grey_weight) = 0 THEN NULL
                   ELSE (SUM(v.grey_weight) - SUM(v.brush_weight)) / SUM(v.grey_weight) END AS loss_rate,
              CASE WHEN SUM(v.composite_weight) = 0
                    OR (SUM(v.brush_weight) + SUM(v.tiedye_output_weight)) = 0 THEN NULL
                   ELSE (SUM(v.brush_weight) + SUM(v.tiedye_output_weight) - SUM(v.composite_weight))
                        / (SUM(v.brush_weight) + SUM(v.tiedye_output_weight)) END AS composite_loss_rate
       FROM v_production_loss v ${whereSql}
       GROUP BY v.color_code_id, v.color_code, v.color_name
       ORDER BY loss_rate DESC`,
      params
    );
  },

  /** 产量汇总：按生产单元统计白胚投入、摇绒产出、加工费 */
  async productionByUnit({ customerId, colorCodeId, dateFrom, dateTo }) {
    const db = getDb();
    const where = [];
    const params = [];
    if (customerId) { where.push('cc.customer_id = ?'); params.push(Number(customerId)); }
    if (colorCodeId) { where.push('cc.color_code_id = ?'); params.push(Number(colorCodeId)); }
    if (dateFrom) { where.push('bo.brushing_date >= ?'); params.push(dateFrom); }
    if (dateTo) { where.push('bo.brushing_date <= ?'); params.push(dateTo); }
    const whereSql = where.length ? `WHERE ${where.join(' AND ')}` : '';
    return db.query(
      `SELECT cc.id AS customer_color_id, c.name AS customer_name, col.code AS color_code,
              COALESCE(ga.grey_weight,0) AS grey_weight,
              COALESCE(bo.output_weight,0) AS brush_weight,
              bo.processing_fee, bo.brushing_date, bo.status AS brushing_status
       FROM customer_color cc
       JOIN customer c ON c.id = cc.customer_id
       JOIN color_code col ON col.id = cc.color_code_id
       LEFT JOIN (SELECT customer_color_id, SUM(allocated_weight) AS grey_weight FROM grey_allocation GROUP BY customer_color_id) ga
         ON ga.customer_color_id = cc.id
       LEFT JOIN brushing_order bo ON bo.customer_color_id = cc.id
       ${whereSql}
       ORDER BY cc.id DESC`,
      params
    );
  },

  /** 汇总总览：总白胚、总摇绒、平均损耗率 */
  async lossSummary({ customerId, colorCodeId }) {
    const db = getDb();
    const where = [];
    const params = [];
    if (customerId) { where.push('v.customer_id = ?'); params.push(Number(customerId)); }
    if (colorCodeId) { where.push('v.color_code_id = ?'); params.push(Number(colorCodeId)); }
    const whereSql = where.length ? `WHERE ${where.join(' AND ')}` : '';
    const row = await db.queryOne(
      `SELECT COUNT(*) AS unit_count,
              COALESCE(SUM(v.grey_weight),0)  AS total_grey_weight,
              COALESCE(SUM(v.bottom_grey_weight),0) AS total_bottom_grey_weight,
              COALESCE(SUM(v.brush_weight),0) AS total_brush_weight,
              COALESCE(SUM(v.tiedye_output_weight),0) AS total_tiedye_output_weight,
              COALESCE(SUM(v.composite_weight),0) AS total_composite_weight,
              COALESCE(SUM(v.composite_loss_weight),0) AS total_composite_loss_weight,
              COALESCE(SUM(v.grey_weight),0) - COALESCE(SUM(v.brush_weight),0) AS total_loss_weight
       FROM v_production_loss v ${whereSql}`,
      params
    );
    return row;
  },
};

export default reportRepository;
