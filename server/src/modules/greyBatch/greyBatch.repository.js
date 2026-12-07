/**
 * 白胚批次仓储层。含剩余匹数/剩余重量统计。
 */
import { getDb } from '../../db/index.js';

const BASE_SELECT = `
  SELECT b.*,
         COALESCE(a.allocated_rolls, 0)  AS allocated_roll_count,
         COALESCE(a.allocated_weight, 0) AS allocated_weight,
         b.roll_count - COALESCE(a.allocated_rolls, 0) AS remain_roll_count,
         b.total_weight - COALESCE(a.allocated_weight, 0) AS remain_weight,
         (SELECT COUNT(*) FROM grey_allocation ga WHERE ga.grey_batch_id = b.id) AS allocation_count,
         m.name AS machine_name
  FROM grey_fabric_batch b
  LEFT JOIN (
    SELECT grey_batch_id, SUM(roll_count) AS allocated_rolls, SUM(allocated_weight) AS allocated_weight
    FROM grey_allocation GROUP BY grey_batch_id
  ) a ON a.grey_batch_id = b.id
  LEFT JOIN machine m ON m.id = b.machine_id
`;

export const greyBatchRepository = {
  /** 列表/库存汇总共用的筛选条件构建（保证统计与列表口径一致） */
  _buildWhere({ keyword, supplier, component, status, dateFrom, dateTo, machineId }) {
    const where = [];
    const params = [];
    if (keyword) {
      where.push('(b.batch_no LIKE ? OR b.supplier LIKE ?)');
      const kw = `%${keyword}%`;
      params.push(kw, kw);
    }
    if (supplier) { where.push('b.supplier = ?'); params.push(supplier); }
    if (component) { where.push('b.component = ?'); params.push(component); }
    if (status !== undefined && status !== null && status !== '') {
      where.push('b.status = ?'); params.push(Number(status));
    }
    if (dateFrom) { where.push('b.purchase_date >= ?'); params.push(dateFrom); }
    if (dateTo) { where.push('b.purchase_date <= ?'); params.push(dateTo); }
    if (machineId !== undefined && machineId !== null && machineId !== '') {
      where.push('b.machine_id = ?'); params.push(Number(machineId));
    }
    return { whereSql: where.length ? `WHERE ${where.join(' AND ')}` : '', params };
  },

  async list({ keyword, supplier, component, status, dateFrom, dateTo, machineId, offset, limit }) {
    const db = getDb();
    const { whereSql, params } = this._buildWhere({ keyword, supplier, component, status, dateFrom, dateTo, machineId });

    const list = await db.query(
      `${BASE_SELECT} ${whereSql} ORDER BY b.id DESC LIMIT ? OFFSET ?`,
      [...params, limit, offset]
    );
    const totalRow = await db.queryOne(`SELECT COUNT(*) AS n FROM grey_fabric_batch b ${whereSql}`, params);
    return { list, total: Number(totalRow.n) };
  },

  async findById(id) {
    return getDb().queryOne(`${BASE_SELECT} WHERE b.id = ?`, [id]);
  },

  async findRaw(id, runner = null) {
    if (runner) return runner.queryOne('SELECT * FROM grey_fabric_batch WHERE id = ?', [id]);
    return getDb().queryOne('SELECT * FROM grey_fabric_batch WHERE id = ?', [id]);
  },

  async findByNo(batchNo) {
    return getDb().queryOne('SELECT * FROM grey_fabric_batch WHERE batch_no = ?', [batchNo]);
  },

  async create(data) {
    const r = await getDb().execute(
      `INSERT INTO grey_fabric_batch
        (batch_no, component, supplier, unit_price, width, gram_weight, roll_count, total_weight, total_amount, machine_id, purchase_date, status, remark)
       VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?)`,
      [data.batchNo, data.component ?? 'face', data.supplier ?? null, data.unitPrice ?? null, data.width ?? null,
        data.gramWeight ?? null, data.rollCount ?? 0, data.totalWeight ?? 0, data.totalAmount ?? null,
        data.machineId ?? null, data.purchaseDate ?? null, data.status ?? 0, data.remark ?? null]
    );
    return r.insertId;
  },

  async update(id, data, runner = null) {
    const exec = (sql, p) => (runner ? runner.execute(sql, p) : getDb().execute(sql, p));
    const fields = [];
    const params = [];
    const map = {
      batchNo: 'batch_no', component: 'component', supplier: 'supplier', unitPrice: 'unit_price', width: 'width',
      gramWeight: 'gram_weight', rollCount: 'roll_count', totalWeight: 'total_weight',
      totalAmount: 'total_amount', machineId: 'machine_id', purchaseDate: 'purchase_date', status: 'status', remark: 'remark',
    };
    for (const [k, col] of Object.entries(map)) {
      if (data[k] !== undefined) { fields.push(`${col} = ?`); params.push(data[k]); }
    }
    if (!fields.length) return 0;
    params.push(id);
    const r = await exec(`UPDATE grey_fabric_batch SET ${fields.join(', ')} WHERE id = ?`, params);
    return r.affectedRows;
  },

  async remove(id) {
    return getDb().execute('DELETE FROM grey_fabric_batch WHERE id = ?', [id]);
  },

  async suppliers() {
    return getDb().query(
      "SELECT DISTINCT supplier FROM grey_fabric_batch WHERE supplier IS NOT NULL AND supplier <> '' ORDER BY supplier"
    );
  },

  /** 库存汇总：批次总数、总匹数、总重量、未分配重量、采购总金额（随筛选条件联动） */
  async inventory(filters = {}) {
    const db = getDb();
    const { whereSql, params } = this._buildWhere(filters);
    const row = await db.queryOne(
      `SELECT COUNT(*) AS batch_count,
              COALESCE(SUM(b.roll_count), 0) AS total_rolls,
              COALESCE(SUM(b.total_weight), 0) AS total_weight,
              COALESCE(SUM(b.total_amount), 0) AS total_amount,
              COALESCE(SUM(a.allocated_rolls), 0) AS allocated_rolls,
              COALESCE(SUM(a.allocated_weight), 0) AS allocated_weight
       FROM grey_fabric_batch b
       LEFT JOIN (
         SELECT grey_batch_id, SUM(roll_count) AS allocated_rolls, SUM(allocated_weight) AS allocated_weight
         FROM grey_allocation GROUP BY grey_batch_id
       ) a ON a.grey_batch_id = b.id
       ${whereSql}`,
      params
    );
    return row;
  },
};

export default greyBatchRepository;
