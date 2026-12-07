/**
 * 复合工单仓储层。
 */
import { getDb } from '../../db/index.js';
import config from '../../config/index.js';

/** 单号序号取最大值的方言表达式（SQLite: INTEGER，MySQL: SIGNED） */
const SEQ_CAST = config.db.client === 'mysql' ? 'SIGNED' : 'INTEGER';

const BASE_SELECT = `
  SELECT co.*,
         c.id AS customer_id, c.name AS customer_name, c.short_name AS customer_short_name,
         col.id AS color_code_id, col.code AS color_code, col.name AS color_name,
         bo.order_no AS brushing_order_no, bo.output_weight AS brushing_output_weight,
         co.bottom_color_name AS tiedye_color_name,
         td.output_weight AS tiedye_output_weight,
         COALESCE(sh.shipped_rolls, 0)  AS shipped_rolls,
         COALESCE(sh.shipped_weight, 0) AS shipped_weight
  FROM composite_order co
  JOIN customer_color cc ON cc.id = co.customer_color_id
  JOIN customer c        ON c.id = cc.customer_id
  JOIN color_code col    ON col.id = cc.color_code_id
  LEFT JOIN brushing_order bo ON bo.id = co.brushing_order_id
  LEFT JOIN (
    SELECT customer_id, color_name, SUM(output_weight) AS output_weight
    FROM tiedye_order GROUP BY customer_id, color_name
  ) td ON td.customer_id = cc.customer_id AND td.color_name = co.bottom_color_name
  LEFT JOIN (
    SELECT composite_order_id, SUM(rolls) AS shipped_rolls, SUM(weight) AS shipped_weight
    FROM shipment GROUP BY composite_order_id
  ) sh ON sh.composite_order_id = co.id
`;

export const compositeOrderRepository = {
  async list({ keyword, status, customerId, colorCodeId, offset, limit }) {
    const db = getDb();
    const where = [];
    const params = [];
    if (keyword) {
      where.push('(co.order_no LIKE ? OR co.supplier LIKE ? OR c.name LIKE ? OR col.code LIKE ?)');
      const kw = `%${keyword}%`;
      params.push(kw, kw, kw, kw);
    }
    if (status !== undefined && status !== null && status !== '') {
      where.push('co.status = ?'); params.push(Number(status));
    }
    if (customerId) { where.push('cc.customer_id = ?'); params.push(Number(customerId)); }
    if (colorCodeId) { where.push('cc.color_code_id = ?'); params.push(Number(colorCodeId)); }
    const whereSql = where.length ? `WHERE ${where.join(' AND ')}` : '';

    const list = await db.query(`${BASE_SELECT} ${whereSql} ORDER BY co.id DESC LIMIT ? OFFSET ?`, [...params, limit, offset]);
    const totalRow = await db.queryOne(
      `SELECT COUNT(*) AS n FROM composite_order co
       JOIN customer_color cc ON cc.id = co.customer_color_id
       JOIN customer c ON c.id = cc.customer_id
       JOIN color_code col ON col.id = cc.color_code_id ${whereSql}`,
      params
    );
    return { list, total: Number(totalRow.n) };
  },

  async findById(id) {
    return getDb().queryOne(`${BASE_SELECT} WHERE co.id = ?`, [id]);
  },

  async findByUnit(customerColorId) {
    return getDb().queryOne('SELECT * FROM composite_order WHERE customer_color_id = ?', [customerColorId]);
  },

  /**
   * 取当天该前缀下已用的最大序号（-NNN 后缀）。
   * 不依赖行数，避免与历史/种子数据冲突导致唯一键碰撞。
   */
  async maxSeqOnDate(datePrefix) {
    const row = await getDb().queryOne(
      `SELECT MAX(CAST(SUBSTR(order_no, LENGTH(?) + 2) AS ${SEQ_CAST})) AS max_seq
       FROM composite_order WHERE order_no LIKE ?`,
      [datePrefix, `${datePrefix}-%`]
    );
    const n = row?.max_seq;
    return n === null || n === undefined ? 0 : Number(n);
  },

  async create(data, runner = null) {
    const exec = (sql, p) => (runner ? runner.execute(sql, p) : getDb().execute(sql, p));
    const r = await exec(
      `INSERT INTO composite_order
        (order_no, customer_color_id, brushing_order_id, supplier, process_type, width, gram_weight,
         meter_count, output_weight, output_roll_count, input_weight, bottom_input_weight, bottom_color_name, bottom_rolls_used,
         unit_price, processing_fee, material_cost, loss_weight, loss_rate, composite_date, status, remark)
       VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)`,
      [data.orderNo, data.customerColorId, data.brushingOrderId ?? null,
        data.supplier ?? null, data.processType ?? null, data.width ?? null, data.gramWeight ?? null,
        data.meterCount ?? null, data.outputWeight ?? 0, data.outputRollCount ?? 0, data.inputWeight ?? 0,
        data.bottomInputWeight ?? 0, data.bottomColorName ?? null, data.bottomRollsUsed ?? 0,
        data.unitPrice ?? null, data.processingFee ?? null, data.materialCost ?? null,
        data.lossWeight ?? null, data.lossRate ?? null, data.compositeDate ?? null,
        data.status ?? 0, data.remark ?? null]
    );
    return r.insertId;
  },

  async update(id, data, runner = null) {
    const exec = (sql, p) => (runner ? runner.execute(sql, p) : getDb().execute(sql, p));
    const fields = [];
    const params = [];
    const map = {
      supplier: 'supplier', processType: 'process_type', width: 'width', gramWeight: 'gram_weight',
      meterCount: 'meter_count', outputWeight: 'output_weight', outputRollCount: 'output_roll_count',
      inputWeight: 'input_weight',
      bottomInputWeight: 'bottom_input_weight', bottomColorName: 'bottom_color_name',
      bottomRollsUsed: 'bottom_rolls_used',
      unitPrice: 'unit_price', processingFee: 'processing_fee', materialCost: 'material_cost',
      lossWeight: 'loss_weight', lossRate: 'loss_rate', compositeDate: 'composite_date',
      status: 'status', remark: 'remark',
    };
    for (const [k, col] of Object.entries(map)) {
      if (data[k] !== undefined) { fields.push(`${col} = ?`); params.push(data[k]); }
    }
    if (!fields.length) return 0;
    params.push(id);
    const r = await exec(`UPDATE composite_order SET ${fields.join(', ')} WHERE id = ?`, params);
    return r.affectedRows;
  },

  async remove(id, runner = null) {
    const exec = (sql, p) => (runner ? runner.execute(sql, p) : getDb().execute(sql, p));
    return exec('DELETE FROM composite_order WHERE id = ?', [id]);
  },

  // ---- 装车（发货）登记 ----

  async listShipments(compositeOrderId) {
    return getDb().query(
      'SELECT * FROM shipment WHERE composite_order_id = ? ORDER BY id DESC',
      [compositeOrderId]
    );
  },

  async findShipment(compositeOrderId, shipmentId) {
    return getDb().queryOne(
      'SELECT * FROM shipment WHERE composite_order_id = ? AND id = ?',
      [compositeOrderId, shipmentId]
    );
  },

  async createShipment(data, runner = null) {
    const exec = (sql, p) => (runner ? runner.execute(sql, p) : getDb().execute(sql, p));
    const r = await exec(
      `INSERT INTO shipment (composite_order_id, rolls, weight, ship_date, remark)
       VALUES (?,?,?,?,?)`,
      [data.compositeOrderId, data.rolls, data.weight ?? 0, data.shipDate ?? null, data.remark ?? null]
    );
    return r.insertId;
  },

  async removeShipment(compositeOrderId, shipmentId, runner = null) {
    const exec = (sql, p) => (runner ? runner.execute(sql, p) : getDb().execute(sql, p));
    return exec('DELETE FROM shipment WHERE composite_order_id = ? AND id = ?', [compositeOrderId, shipmentId]);
  },

  async sumShipmentRolls(compositeOrderId, excludeId = null, runner = null) {
    const exec = (sql, p) => (runner ? runner.queryOne(sql, p) : getDb().queryOne(sql, p));
    const sql = excludeId
      ? 'SELECT COALESCE(SUM(rolls),0) AS n FROM shipment WHERE composite_order_id = ? AND id <> ?'
      : 'SELECT COALESCE(SUM(rolls),0) AS n FROM shipment WHERE composite_order_id = ?';
    const params = excludeId ? [compositeOrderId, excludeId] : [compositeOrderId];
    const row = await exec(sql, params);
    return Number(row.n);
  },

  /** 成品库存：按生产单元汇总（复合产出 − 已装车 = 库存） */
  async productStock() {
    return getDb().query(
      `SELECT cc.id AS customer_color_id,
              c.name AS customer_name, c.short_name AS customer_short_name,
              col.code AS color_code, col.name AS color_name,
              co.id AS composite_order_id, co.order_no AS composite_order_no,
              co.status AS composite_status,
              co.output_weight, co.output_roll_count,
              COALESCE(SUM(s.rolls), 0)  AS shipped_rolls,
              COALESCE(SUM(s.weight), 0) AS shipped_weight
       FROM composite_order co
       JOIN customer_color cc ON cc.id = co.customer_color_id
       JOIN customer c        ON c.id = cc.customer_id
       JOIN color_code col    ON col.id = cc.color_code_id
       LEFT JOIN shipment s   ON s.composite_order_id = co.id
       GROUP BY co.id, cc.id, c.name, c.short_name, col.code, col.name, co.order_no, co.status,
                co.output_weight, co.output_roll_count
       ORDER BY co.id DESC`
    );
  },
};

export default compositeOrderRepository;
