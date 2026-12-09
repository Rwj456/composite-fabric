/**
 * 摇绒工单仓储层。
 */
import { getDb } from '../../db/index.js';
import config from '../../config/index.js';

/** 单号序号取最大值的方言表达式（SQLite: INTEGER，MySQL: SIGNED） */
const SEQ_CAST = config.db.client === 'mysql' ? 'SIGNED' : 'INTEGER';

const BASE_SELECT = `
  SELECT bo.*,
         c.id AS customer_id, c.name AS customer_name, c.short_name AS customer_short_name,
         col.id AS color_code_id, col.code AS color_code, col.name AS color_name,
         COALESCE(ga.grey_weight, 0) AS grey_weight,
         COALESCE(ga.grey_rolls, 0)  AS grey_roll_count,
         do2.order_no AS dyeing_order_no, do2.input_weight AS dyeing_input_weight
  FROM brushing_order bo
  JOIN customer_color cc ON cc.id = bo.customer_color_id
  JOIN customer c        ON c.id = cc.customer_id
  JOIN color_code col    ON col.id = cc.color_code_id
  LEFT JOIN (
    SELECT customer_color_id, SUM(allocated_weight) AS grey_weight, SUM(roll_count) AS grey_rolls
    FROM grey_allocation GROUP BY customer_color_id
  ) ga ON ga.customer_color_id = cc.id
  LEFT JOIN dyeing_order do2 ON do2.id = bo.dyeing_order_id
`;

export const brushingOrderRepository = {
  async list({ keyword, status, customerId, colorCodeId, offset, limit }) {
    const db = getDb();
    const where = [];
    const params = [];
    if (keyword) {
      where.push('(bo.order_no LIKE ? OR bo.supplier LIKE ? OR c.name LIKE ? OR col.code LIKE ?)');
      const kw = `%${keyword}%`;
      params.push(kw, kw, kw, kw);
    }
    if (status !== undefined && status !== null && status !== '') {
      where.push('bo.status = ?'); params.push(Number(status));
    }
    if (customerId) { where.push('cc.customer_id = ?'); params.push(Number(customerId)); }
    if (colorCodeId) { where.push('cc.color_code_id = ?'); params.push(Number(colorCodeId)); }
    const whereSql = where.length ? `WHERE ${where.join(' AND ')}` : '';

    const list = await db.query(`${BASE_SELECT} ${whereSql} ORDER BY bo.id DESC LIMIT ? OFFSET ?`, [...params, limit, offset]);
    const totalRow = await db.queryOne(
      `SELECT COUNT(*) AS n FROM brushing_order bo
       JOIN customer_color cc ON cc.id = bo.customer_color_id
       JOIN customer c ON c.id = cc.customer_id
       JOIN color_code col ON col.id = cc.color_code_id ${whereSql}`,
      params
    );
    return { list, total: Number(totalRow.n) };
  },

  async findById(id) {
    return getDb().queryOne(`${BASE_SELECT} WHERE bo.id = ?`, [id]);
  },

  async findByUnit(customerColorId) {
    return getDb().queryOne('SELECT * FROM brushing_order WHERE customer_color_id = ?', [customerColorId]);
  },

  /** 按印染工单 id 查引用（撤销印染前的下游检查） */
  async findByDyeingOrder(dyeingOrderId) {
    return getDb().queryOne(
      'SELECT id, order_no FROM brushing_order WHERE dyeing_order_id = ?',
      [dyeingOrderId]
    );
  },

  /**
   * 取当天该前缀下已用的最大序号（-NNN 后缀）。
   * 不依赖行数，避免与历史/种子数据冲突导致唯一键碰撞。
   */
  async maxSeqOnDate(datePrefix) {
    const row = await getDb().queryOne(
      `SELECT MAX(CAST(SUBSTR(order_no, LENGTH(?) + 2) AS ${SEQ_CAST})) AS max_seq
       FROM brushing_order WHERE order_no LIKE ?`,
      [datePrefix, `${datePrefix}-%`]
    );
    const n = row?.max_seq;
    return n === null || n === undefined ? 0 : Number(n);
  },

  async create(data, runner = null) {
    const exec = (sql, p) => (runner ? runner.execute(sql, p) : getDb().execute(sql, p));
    const r = await exec(
      `INSERT INTO brushing_order
        (order_no, dyeing_order_id, customer_color_id, supplier, width, gram_weight, roll_count,
         output_weight, unit_price, processing_fee, loss_weight, loss_rate, brushing_date, status, remark)
       VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)`,
      [data.orderNo, data.dyeingOrderId ?? null, data.customerColorId, data.supplier ?? null, data.width ?? null,
        data.gramWeight ?? null, data.rollCount ?? 0, data.outputWeight ?? 0, data.unitPrice ?? null,
        data.processingFee ?? null, data.lossWeight ?? null, data.lossRate ?? null,
        data.brushingDate ?? null, data.status ?? 0, data.remark ?? null]
    );
    return r.insertId;
  },

  async update(id, data, runner = null) {
    const exec = (sql, p) => (runner ? runner.execute(sql, p) : getDb().execute(sql, p));
    const fields = [];
    const params = [];
    const map = {
      supplier: 'supplier', width: 'width', gramWeight: 'gram_weight', rollCount: 'roll_count',
      outputWeight: 'output_weight', unitPrice: 'unit_price', processingFee: 'processing_fee',
      lossWeight: 'loss_weight', lossRate: 'loss_rate', brushingDate: 'brushing_date',
      status: 'status', remark: 'remark', orderNo: 'order_no', dyeingOrderId: 'dyeing_order_id',
    };
    for (const [k, col] of Object.entries(map)) {
      if (data[k] !== undefined) { fields.push(`${col} = ?`); params.push(data[k]); }
    }
    if (!fields.length) return 0;
    params.push(id);
    const r = await exec(`UPDATE brushing_order SET ${fields.join(', ')} WHERE id = ?`, params);
    return r.affectedRows;
  },

  async remove(id, runner = null) {
    const exec = (sql, p) => (runner ? runner.execute(sql, p) : getDb().execute(sql, p));
    return exec('DELETE FROM brushing_order WHERE id = ?', [id]);
  },
};

export default brushingOrderRepository;
