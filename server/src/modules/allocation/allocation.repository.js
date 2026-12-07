/**
 * 白胚分配仓储层。
 */
import { getDb } from '../../db/index.js';

const BASE_SELECT = `
  SELECT ga.*,
         b.batch_no, b.supplier AS batch_supplier, b.roll_count AS batch_roll_count,
         b.total_weight AS batch_total_weight,
         c.id AS customer_id, c.name AS customer_name, c.short_name AS customer_short_name,
         col.id AS color_code_id, col.code AS color_code, col.name AS color_name,
         do2.id AS dyeing_order_id, do2.order_no AS dyeing_order_no
  FROM grey_allocation ga
  LEFT JOIN grey_fabric_batch b ON b.id = ga.grey_batch_id
  LEFT JOIN customer_color cc ON cc.id = ga.customer_color_id
  LEFT JOIN color_code col    ON col.id = cc.color_code_id
  LEFT JOIN customer c        ON c.id = COALESCE(cc.customer_id, ga.customer_id)
  LEFT JOIN dyeing_order do2 ON do2.customer_color_id = ga.customer_color_id
`;

export const allocationRepository = {
  async listByBatch(batchId) {
    return getDb().query(`${BASE_SELECT} WHERE ga.grey_batch_id = ? ORDER BY ga.id`, [batchId]);
  },

  async list({ batchId, customerColorId, offset, limit }) {
    const db = getDb();
    const where = [];
    const params = [];
    if (batchId) { where.push('ga.grey_batch_id = ?'); params.push(Number(batchId)); }
    if (customerColorId) { where.push('ga.customer_color_id = ?'); params.push(Number(customerColorId)); }
    const whereSql = where.length ? `WHERE ${where.join(' AND ')}` : '';
    const list = await db.query(`${BASE_SELECT} ${whereSql} ORDER BY ga.id DESC LIMIT ? OFFSET ?`, [...params, limit, offset]);
    const totalRow = await db.queryOne(`SELECT COUNT(*) AS n FROM grey_allocation ga ${whereSql}`, params);
    return { list, total: Number(totalRow.n) };
  },

  async findById(id) {
    return getDb().queryOne(`${BASE_SELECT} WHERE ga.id = ?`, [id]);
  },

  async create(data, runner = null) {
    const exec = (sql, p) => (runner ? runner.execute(sql, p) : getDb().execute(sql, p));
    const isBottom = data.component === 'bottom';
    const r = await exec(
      `INSERT INTO grey_allocation
        (grey_batch_id, customer_color_id, customer_id, bottom_color_name, component, roll_count, unit_weight, allocated_weight, operator)
       VALUES (?,?,?,?,?,?,?,?,?)`,
      [data.greyBatchId,
        isBottom ? null : data.customerColorId,
        isBottom ? data.customerId : null,
        isBottom ? data.bottomColorName : null,
        data.component ?? 'face', data.rollCount, data.unitWeight, data.allocatedWeight, data.operator ?? null]
    );
    return r.insertId;
  },

  async update(id, data, runner = null) {
    const exec = (sql, p) => (runner ? runner.execute(sql, p) : getDb().execute(sql, p));
    const fields = [];
    const params = [];
    const map = { rollCount: 'roll_count', unitWeight: 'unit_weight', allocatedWeight: 'allocated_weight', operator: 'operator' };
    for (const [k, col] of Object.entries(map)) {
      if (data[k] !== undefined) { fields.push(`${col} = ?`); params.push(data[k]); }
    }
    if (!fields.length) return 0;
    params.push(id);
    const r = await exec(`UPDATE grey_allocation SET ${fields.join(', ')} WHERE id = ?`, params);
    return r.affectedRows;
  },

  async remove(id, runner = null) {
    const exec = (sql, p) => (runner ? runner.execute(sql, p) : getDb().execute(sql, p));
    return exec('DELETE FROM grey_allocation WHERE id = ?', [id]);
  },

  /** 某批次已分配匹数（可选排除某条，用于编辑校验） */
  async sumRollsByBatch(batchId, excludeId = null, runner = null) {
    const exec = (sql, p) => (runner ? runner.queryOne(sql, p) : getDb().queryOne(sql, p));
    const sql = excludeId
      ? 'SELECT COALESCE(SUM(roll_count),0) AS rolls FROM grey_allocation WHERE grey_batch_id = ? AND id <> ?'
      : 'SELECT COALESCE(SUM(roll_count),0) AS rolls FROM grey_allocation WHERE grey_batch_id = ?';
    const params = excludeId ? [batchId, excludeId] : [batchId];
    const row = await exec(sql, params);
    return Number(row.rolls);
  },

  /** 某批次已分配总重量（可选排除某条，用于底部批次的重量容量校验） */
  async sumWeightByBatch(batchId, excludeId = null, runner = null) {
    const exec = (sql, p) => (runner ? runner.queryOne(sql, p) : getDb().queryOne(sql, p));
    const sql = excludeId
      ? 'SELECT COALESCE(SUM(allocated_weight),0) AS weight FROM grey_allocation WHERE grey_batch_id = ? AND id <> ?'
      : 'SELECT COALESCE(SUM(allocated_weight),0) AS weight FROM grey_allocation WHERE grey_batch_id = ?';
    const params = excludeId ? [batchId, excludeId] : [batchId];
    const row = await exec(sql, params);
    return Number(row.weight);
  },

  /** 某生产单元（面部）的白胚汇总 */
  async sumByUnit(customerColorId, runner = null) {
    const exec = (sql, p) => (runner ? runner.queryOne(sql, p) : getDb().queryOne(sql, p));
    const row = await exec(
      `SELECT COALESCE(SUM(allocated_weight),0) AS weight, COALESCE(SUM(roll_count),0) AS rolls
       FROM grey_allocation WHERE customer_color_id = ?`,
      [customerColorId]
    );
    return {
      weight: Number(row.weight),
      rolls: Number(row.rolls),
      faceWeight: Number(row.weight),
      faceRolls: Number(row.rolls),
      bottomWeight: 0,
      bottomRolls: 0,
    };
  },

  /** 某客户+色名的底部白胚归集（扎染投入分母） */
  async sumBottomFor(customerId, colorName, runner = null) {
    const exec = (sql, p) => (runner ? runner.queryOne(sql, p) : getDb().queryOne(sql, p));
    const row = await exec(
      `SELECT COALESCE(SUM(allocated_weight),0) AS weight, COALESCE(SUM(roll_count),0) AS rolls
       FROM grey_allocation
       WHERE component = 'bottom' AND customer_id = ? AND bottom_color_name = ?`,
      [customerId, colorName]
    );
    return { weight: Number(row.weight), rolls: Number(row.rolls) };
  },

  /** 底部总量池：所有底部采购批次汇总 vs 底部分配已用（匹数/重量） */
  async bottomPool(runner = null) {
    const exec = (sql, p) => (runner ? runner.queryOne(sql, p) : getDb().queryOne(sql, p));
    const total = await exec(
      `SELECT COALESCE(SUM(roll_count),0) AS rolls, COALESCE(SUM(total_weight),0) AS weight
       FROM grey_fabric_batch WHERE component = 'bottom'`
    );
    const used = await exec(
      `SELECT COALESCE(SUM(roll_count),0) AS rolls, COALESCE(SUM(allocated_weight),0) AS weight
       FROM grey_allocation WHERE component = 'bottom'`
    );
    const totalRolls = Number(total.rolls);
    const totalWeight = Number(total.weight);
    const allocatedRolls = Number(used.rolls);
    const allocatedWeight = Number(used.weight);
    return {
      totalRolls,
      totalWeight,
      allocatedRolls,
      allocatedWeight,
      remainRolls: Math.max(0, totalRolls - allocatedRolls),
      remainWeight: Math.max(0, totalWeight - allocatedWeight),
    };
  },

  /** 该生产单元是否已被印染工单引用 */
  async isReferencedByDyeing(customerColorId, runner = null) {
    const exec = (sql, p) => (runner ? runner.queryOne(sql, p) : getDb().queryOne(sql, p));
    const row = await exec('SELECT id, order_no FROM dyeing_order WHERE customer_color_id = ?', [customerColorId]);
    return row || null;
  },

  /** 该客户+色名的底部白胚是否已被扎染工单引用 */
  async isReferencedByTiedye(customerId, colorName, runner = null) {
    const exec = (sql, p) => (runner ? runner.queryOne(sql, p) : getDb().queryOne(sql, p));
    const row = await exec(
      'SELECT id, order_no FROM tiedye_order WHERE customer_id = ? AND color_name = ?',
      [customerId, colorName]
    );
    return row || null;
  },
};

export default allocationRepository;
