/**
 * 印染工单仓储层。
 */
import { getDb } from '../../db/index.js';
import config from '../../config/index.js';

/** 单号序号取最大值的方言表达式（SQLite: INTEGER，MySQL: SIGNED） */
const SEQ_CAST = config.db.client === 'mysql' ? 'SIGNED' : 'INTEGER';

const BASE_SELECT = `
  SELECT do2.*,
         c.id AS customer_id, c.name AS customer_name, c.short_name AS customer_short_name,
         col.id AS color_code_id, col.code AS color_code, col.name AS color_name,
         COALESCE(ga.grey_weight, 0)  AS grey_weight,
         COALESCE(ga.grey_rolls, 0)   AS grey_roll_count,
         bo.id AS brushing_order_id, bo.order_no AS brushing_order_no
  FROM dyeing_order do2
  JOIN customer_color cc ON cc.id = do2.customer_color_id
  JOIN customer c        ON c.id = cc.customer_id
  JOIN color_code col    ON col.id = cc.color_code_id
  LEFT JOIN (
    SELECT customer_color_id, SUM(allocated_weight) AS grey_weight, SUM(roll_count) AS grey_rolls
    FROM grey_allocation GROUP BY customer_color_id
  ) ga ON ga.customer_color_id = cc.id
  LEFT JOIN brushing_order bo ON bo.customer_color_id = cc.id
`;

export const dyeingOrderRepository = {
  async list({ keyword, status, customerId, colorCodeId, offset, limit }) {
    const db = getDb();
    const where = [];
    const params = [];
    if (keyword) {
      where.push('(do2.order_no LIKE ? OR do2.supplier LIKE ? OR c.name LIKE ? OR col.code LIKE ?)');
      const kw = `%${keyword}%`;
      params.push(kw, kw, kw, kw);
    }
    if (status !== undefined && status !== null && status !== '') {
      where.push('do2.status = ?'); params.push(Number(status));
    }
    if (customerId) { where.push('cc.customer_id = ?'); params.push(Number(customerId)); }
    if (colorCodeId) { where.push('cc.color_code_id = ?'); params.push(Number(colorCodeId)); }
    const whereSql = where.length ? `WHERE ${where.join(' AND ')}` : '';

    const list = await db.query(`${BASE_SELECT} ${whereSql} ORDER BY do2.id DESC LIMIT ? OFFSET ?`, [...params, limit, offset]);
    const totalRow = await db.queryOne(
      `SELECT COUNT(*) AS n FROM dyeing_order do2
       JOIN customer_color cc ON cc.id = do2.customer_color_id
       JOIN customer c ON c.id = cc.customer_id
       JOIN color_code col ON col.id = cc.color_code_id ${whereSql}`,
      params
    );
    return { list, total: Number(totalRow.n) };
  },

  async findById(id) {
    return getDb().queryOne(`${BASE_SELECT} WHERE do2.id = ?`, [id]);
  },

  async findByUnit(customerColorId) {
    return getDb().queryOne('SELECT * FROM dyeing_order WHERE customer_color_id = ?', [customerColorId]);
  },

  /**
   * 取当天该前缀下已用的最大序号（-NNN 后缀），用于生成下一个单号。
   * 不依赖行数，避免与历史/种子数据冲突导致唯一键碰撞。
   */
  async maxSeqOnDate(datePrefix) {
    const row = await getDb().queryOne(
      `SELECT MAX(CAST(SUBSTR(order_no, LENGTH(?) + 2) AS ${SEQ_CAST})) AS max_seq
       FROM dyeing_order WHERE order_no LIKE ?`,
      [datePrefix, `${datePrefix}-%`]
    );
    const n = row?.max_seq;
    return n === null || n === undefined ? 0 : Number(n);
  },

  async create(data, runner = null) {
    const exec = (sql, p) => (runner ? runner.execute(sql, p) : getDb().execute(sql, p));
    const r = await exec(
      `INSERT INTO dyeing_order
        (order_no, customer_color_id, supplier, unit_price, width, input_weight, dyeing_date, status, remark)
       VALUES (?,?,?,?,?,?,?,?,?)`,
      [data.orderNo, data.customerColorId, data.supplier ?? null, data.unitPrice ?? null, data.width ?? null,
        data.inputWeight ?? 0, data.dyeingDate ?? null, data.status ?? 0, data.remark ?? null]
    );
    return r.insertId;
  },

  async update(id, data, runner = null) {
    const exec = (sql, p) => (runner ? runner.execute(sql, p) : getDb().execute(sql, p));
    const fields = [];
    const params = [];
    const map = {
      supplier: 'supplier', unitPrice: 'unit_price', width: 'width',
      inputWeight: 'input_weight', dyeingDate: 'dyeing_date', status: 'status', remark: 'remark', orderNo: 'order_no',
    };
    for (const [k, col] of Object.entries(map)) {
      if (data[k] !== undefined) { fields.push(`${col} = ?`); params.push(data[k]); }
    }
    if (!fields.length) return 0;
    params.push(id);
    const r = await exec(`UPDATE dyeing_order SET ${fields.join(', ')} WHERE id = ?`, params);
    return r.affectedRows;
  },

  async remove(id, runner = null) {
    const exec = (sql, p) => (runner ? runner.execute(sql, p) : getDb().execute(sql, p));
    return exec('DELETE FROM dyeing_order WHERE id = ?', [id]);
  },
};

export default dyeingOrderRepository;
