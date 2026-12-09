/**
 * 生产单元（客户-色号）仓储层。
 * 该表是损耗与产量的统计枢纽，查询时联表带出客户名/色号与进度。
 */
import { getDb } from '../../db/index.js';

const BASE_SELECT = `
  SELECT cc.*,
         c.code AS customer_code, c.name AS customer_name, c.short_name AS customer_short_name,
         col.code AS color_code, col.name AS color_name, col.category AS color_category,
         COALESCE(ga.face_weight, 0)    AS grey_weight,
         COALESCE(ga.face_rolls, 0)     AS grey_roll_count,
         COALESCE(bo.output_weight, 0) AS brush_weight,
         do2.id AS dyeing_order_id, do2.order_no AS dyeing_order_no, do2.status AS dyeing_status,
         do2.input_weight AS dyeing_input_weight,
         bo.id  AS brushing_order_id, bo.order_no AS brushing_order_no, bo.status AS brushing_status,
         bo.loss_weight AS loss_weight, bo.loss_rate AS loss_rate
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
`;

export const customerColorRepository = {
  async list({ customerId, colorCodeId, status, keyword, offset, limit }) {
    const db = getDb();
    const where = [];
    const params = [];
    if (customerId) { where.push('cc.customer_id = ?'); params.push(Number(customerId)); }
    if (colorCodeId) { where.push('cc.color_code_id = ?'); params.push(Number(colorCodeId)); }
    if (status !== undefined && status !== null && status !== '') {
      where.push('cc.status = ?'); params.push(Number(status));
    }
    if (keyword) {
      where.push('(c.name LIKE ? OR c.code LIKE ? OR col.code LIKE ? OR col.name LIKE ?)');
      const kw = `%${keyword}%`;
      params.push(kw, kw, kw, kw);
    }
    const whereSql = where.length ? `WHERE ${where.join(' AND ')}` : '';
    const list = await db.query(
      `${BASE_SELECT} ${whereSql} ORDER BY cc.id DESC LIMIT ? OFFSET ?`,
      [...params, limit, offset]
    );
    const totalRow = await db.queryOne(
      `SELECT COUNT(*) AS n FROM customer_color cc
       JOIN customer c ON c.id = cc.customer_id
       JOIN color_code col ON col.id = cc.color_code_id ${whereSql}`,
      params
    );
    return { list, total: Number(totalRow.n) };
  },

  async findById(id) {
    return getDb().queryOne(`${BASE_SELECT} WHERE cc.id = ?`, [id]);
  },

  async findRaw(id) {
    return getDb().queryOne('SELECT * FROM customer_color WHERE id = ?', [id]);
  },

  async findByPair(customerId, colorCodeId) {
    return getDb().queryOne(
      'SELECT * FROM customer_color WHERE customer_id = ? AND color_code_id = ?',
      [customerId, colorCodeId]
    );
  },

  async create(data, runner = null) {
    const exec = (sql, p) => (runner ? runner.execute(sql, p) : getDb().execute(sql, p));
    const r = await exec(
      'INSERT INTO customer_color (customer_id, color_code_id, demand_remark, status) VALUES (?,?,?,?)',
      [data.customerId, data.colorCodeId, data.demandRemark ?? null, data.status ?? 0]
    );
    return r.insertId;
  },

  async update(id, data, runner = null) {
    const exec = (sql, p) => (runner ? runner.execute(sql, p) : getDb().execute(sql, p));
    const fields = [];
    const params = [];
    const map = { demandRemark: 'demand_remark', status: 'status' };
    for (const [k, col] of Object.entries(map)) {
      if (data[k] !== undefined) { fields.push(`${col} = ?`); params.push(data[k]); }
    }
    if (!fields.length) return 0;
    params.push(id);
    const r = await exec(`UPDATE customer_color SET ${fields.join(', ')} WHERE id = ?`, params);
    return r.affectedRows;
  },

  async remove(id, runner = null) {
    const exec = (sql, p) => (runner ? runner.execute(sql, p) : getDb().execute(sql, p));
    return exec('DELETE FROM customer_color WHERE id = ?', [id]);
  },

  /** 该生产单元是否已有分配/印染/摇绒等下游引用 */
  async countReferences(id) {
    const db = getDb();
    const alloc = await db.queryOne('SELECT COUNT(*) AS n FROM grey_allocation WHERE customer_color_id = ?', [id]);
    const dye = await db.queryOne('SELECT COUNT(*) AS n FROM dyeing_order WHERE customer_color_id = ?', [id]);
    const brush = await db.queryOne('SELECT COUNT(*) AS n FROM brushing_order WHERE customer_color_id = ?', [id]);
    return {
      allocations: Number(alloc.n),
      dyeing: Number(dye.n),
      brushing: Number(brush.n),
      total: Number(alloc.n) + Number(dye.n) + Number(brush.n),
    };
  },

  /** 客户×色号 矩阵：全部客户、全部启用色号、以及已建单元 */
  async matrix() {
    const db = getDb();
    const customers = await db.query('SELECT id, code, name, short_name FROM customer WHERE status = 1 ORDER BY id');
    const colors = await db.query(
      'SELECT id, code, name, category FROM color_code WHERE status = 1 ORDER BY code'
    );
    const units = await db.query(
      `SELECT cc.id, cc.customer_id, cc.color_code_id, cc.status, cc.demand_remark,
              COALESCE(ga.face_weight,0) AS grey_weight,
              bo.loss_rate AS loss_rate
       FROM customer_color cc
       LEFT JOIN (
         SELECT customer_color_id, SUM(allocated_weight) AS face_weight
         FROM grey_allocation WHERE customer_color_id IS NOT NULL
         GROUP BY customer_color_id
       ) ga ON ga.customer_color_id = cc.id
       LEFT JOIN brushing_order bo ON bo.customer_color_id = cc.id`
    );
    const cellMap = {};
    for (const u of units) {
      cellMap[`${u.customer_id}_${u.color_code_id}`] = {
        unitId: Number(u.id),
        status: Number(u.status),
        demandRemark: u.demand_remark,
        greyWeight: u.grey_weight === null ? 0 : Number(u.grey_weight),
        lossRate: u.loss_rate === null ? null : Number(u.loss_rate),
      };
    }
    return { customers, colors, cells: cellMap };
  },
};

export default customerColorRepository;
