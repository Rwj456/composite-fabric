/**
 * 扎染工单仓储层（底部组分：客户+色名）。
 * 口径：投入匹数 → 投入重量（池均价推算/手输）→ 扎染后匹数/重量（产出）→ 损耗；
 * 产出即库存入账，复合出账扣减。
 */
import { getDb } from '../../db/index.js';
import config from '../../config/index.js';

/** 单号序号取最大值的方言表达式（SQLite: INTEGER，MySQL: SIGNED） */
const SEQ_CAST = config.db.client === 'mysql' ? 'SIGNED' : 'INTEGER';

const BASE_SELECT = `
  SELECT td.*,
         c.name AS customer_name, c.short_name AS customer_short_name
  FROM tiedye_order td
  JOIN customer c ON c.id = td.customer_id
`;

export const tiedyeOrderRepository = {
  async list({ keyword, status, customerId, colorName, offset, limit }) {
    const db = getDb();
    const where = [];
    const params = [];
    if (keyword) {
      where.push('(td.order_no LIKE ? OR td.supplier LIKE ? OR c.name LIKE ? OR td.color_name LIKE ?)');
      const kw = `%${keyword}%`;
      params.push(kw, kw, kw, kw);
    }
    if (status !== undefined && status !== null && status !== '') {
      where.push('td.status = ?'); params.push(Number(status));
    }
    if (customerId) { where.push('td.customer_id = ?'); params.push(Number(customerId)); }
    if (colorName) { where.push('td.color_name = ?'); params.push(colorName); }
    const whereSql = where.length ? `WHERE ${where.join(' AND ')}` : '';

    const list = await db.query(`${BASE_SELECT} ${whereSql} ORDER BY td.id DESC LIMIT ? OFFSET ?`, [...params, limit, offset]);
    const totalRow = await db.queryOne(
      `SELECT COUNT(*) AS n FROM tiedye_order td
       JOIN customer c ON c.id = td.customer_id ${whereSql}`,
      params
    );
    return { list, total: Number(totalRow.n) };
  },

  async findById(id) {
    return getDb().queryOne(`${BASE_SELECT} WHERE td.id = ?`, [id]);
  },

  async findByCustomerColorName(customerId, colorName) {
    return getDb().queryOne(
      'SELECT * FROM tiedye_order WHERE customer_id = ? AND color_name = ?',
      [customerId, colorName]
    );
  },

  /** 历史色名收集：底部分配 + 扎染工单中出现过的色名（按客户） */
  async colorNames(customerId) {
    const rows = await getDb().query(
      `SELECT color_name FROM (
         SELECT bottom_color_name AS color_name FROM grey_allocation
          WHERE component = 'bottom' AND customer_id = ? AND bottom_color_name IS NOT NULL
         UNION
         SELECT color_name FROM tiedye_order WHERE customer_id = ?
       ) t
       WHERE color_name <> ''
       ORDER BY color_name`,
      [customerId, customerId]
    );
    return rows.map((r) => r.color_name);
  },

  /**
   * 扎染库存账（按客户+色名）：
   * 产出 = Σ扎染产出（匹数/重量）；已用 = Σ复合出账（bottom_rolls_used/bottom_input_weight）；
   * 库存 = 产出 − 已用。
   */
  async stock(customerId = null) {
    const db = getDb();
    const params = [];
    let where = '';
    if (customerId) { where = 'WHERE td.customer_id = ?'; params.push(Number(customerId)); }
    const rows = await db.query(
      `SELECT td.customer_id,
              MAX(c.name) AS customer_name,
              td.color_name,
              COALESCE(SUM(td.output_roll_count), 0) AS output_rolls,
              COALESCE(SUM(td.output_weight), 0)     AS output_weight,
              COALESCE(SUM(td.input_weight), 0)      AS input_weight
       FROM tiedye_order td
       JOIN customer c ON c.id = td.customer_id
       ${where}
       GROUP BY td.customer_id, td.color_name`,
      params
    );
    const usedRows = await db.query(
      `SELECT cc.customer_id,
              co.bottom_color_name AS color_name,
              COALESCE(SUM(co.bottom_rolls_used), 0)    AS used_rolls,
              COALESCE(SUM(co.bottom_input_weight), 0)  AS used_weight
       FROM composite_order co
       JOIN customer_color cc ON cc.id = co.customer_color_id
       ${customerId ? 'WHERE cc.customer_id = ?' : ''}
       GROUP BY cc.customer_id, co.bottom_color_name`,
      customerId ? [Number(customerId)] : []
    );
    const usedMap = new Map(usedRows.map((r) => [`${r.customer_id}_${r.color_name}`, r]));
    return rows.map((r) => {
      const used = usedMap.get(`${r.customer_id}_${r.color_name}`) || { used_rolls: 0, used_weight: 0 };
      const outputRolls = Number(r.output_rolls);
      const outputWeight = Number(r.output_weight);
      const usedRolls = Number(used.used_rolls);
      const usedWeight = Number(used.used_weight);
      return {
        customerId: Number(r.customer_id),
        customerName: r.customer_name,
        colorName: r.color_name,
        inputWeight: Number(r.input_weight),
        outputRolls,
        outputWeight,
        usedRolls,
        usedWeight,
        stockRolls: outputRolls - usedRolls,
        stockWeight: Math.round((outputWeight - usedWeight) * 1000) / 1000,
      };
    });
  },

  /** 某客户+色名的库存行（复合出账校验用） */
  async stockRow(customerId, colorName) {
    const rows = await this.stock(customerId);
    return rows.find((r) => r.colorName === colorName) || {
      customerId: Number(customerId), colorName, outputRolls: 0, outputWeight: 0, usedRolls: 0, usedWeight: 0, stockRolls: 0, stockWeight: 0,
    };
  },

  /**
   * 取当天该前缀下已用的最大序号（-NNN 后缀）。
   * 不依赖行数，避免与历史/种子数据冲突导致唯一键碰撞。
   */
  async maxSeqOnDate(datePrefix) {
    const row = await getDb().queryOne(
      `SELECT MAX(CAST(SUBSTR(order_no, LENGTH(?) + 2) AS ${SEQ_CAST})) AS max_seq
       FROM tiedye_order WHERE order_no LIKE ?`,
      [datePrefix, `${datePrefix}-%`]
    );
    const n = row?.max_seq;
    return n === null || n === undefined ? 0 : Number(n);
  },

  async create(data, runner = null) {
    const exec = (sql, p) => (runner ? runner.execute(sql, p) : getDb().execute(sql, p));
    const r = await exec(
      `INSERT INTO tiedye_order
        (order_no, customer_id, color_name, supplier, width, gram_weight,
         input_roll_count, input_weight, output_roll_count, output_weight,
         unit_price, processing_fee, loss_weight, loss_rate, tie_dye_date, status, remark)
       VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)`,
      [data.orderNo, data.customerId, data.colorName, data.supplier ?? null, data.width ?? null,
        data.gramWeight ?? null, data.inputRollCount ?? 0, data.inputWeight ?? 0,
        data.outputRollCount ?? 0, data.outputWeight ?? 0, data.unitPrice ?? null,
        data.processingFee ?? null, data.lossWeight ?? null, data.lossRate ?? null,
        data.tieDyeDate ?? null, data.status ?? 0, data.remark ?? null]
    );
    return r.insertId;
  },

  async update(id, data, runner = null) {
    const exec = (sql, p) => (runner ? runner.execute(sql, p) : getDb().execute(sql, p));
    const fields = [];
    const params = [];
    const map = {
      supplier: 'supplier', width: 'width', gramWeight: 'gram_weight',
      inputRollCount: 'input_roll_count', inputWeight: 'input_weight',
      outputRollCount: 'output_roll_count', outputWeight: 'output_weight',
      unitPrice: 'unit_price', processingFee: 'processing_fee', lossWeight: 'loss_weight', lossRate: 'loss_rate',
      tieDyeDate: 'tie_dye_date', status: 'status', remark: 'remark',
    };
    for (const [k, col] of Object.entries(map)) {
      if (data[k] !== undefined) { fields.push(`${col} = ?`); params.push(data[k]); }
    }
    if (!fields.length) return 0;
    params.push(id);
    const r = await exec(`UPDATE tiedye_order SET ${fields.join(', ')} WHERE id = ?`, params);
    return r.affectedRows;
  },

  async remove(id, runner = null) {
    const exec = (sql, p) => (runner ? runner.execute(sql, p) : getDb().execute(sql, p));
    return exec('DELETE FROM tiedye_order WHERE id = ?', [id]);
  },
};

export default tiedyeOrderRepository;
