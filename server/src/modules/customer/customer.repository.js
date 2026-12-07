/**
 * 客户仓储层：只负责数据访问，不含业务规则。
 */
import { getDb } from '../../db/index.js';

const NUM_FIELDS = ['id', 'status'];

export const customerRepository = {
  async list({ keyword, status, offset, limit }) {
    const db = getDb();
    const where = [];
    const params = [];
    if (keyword) {
      where.push('(name LIKE ? OR code LIKE ? OR short_name LIKE ? OR contact LIKE ?)');
      const kw = `%${keyword}%`;
      params.push(kw, kw, kw, kw);
    }
    if (status !== undefined && status !== null && status !== '') {
      where.push('status = ?');
      params.push(Number(status));
    }
    const whereSql = where.length ? `WHERE ${where.join(' AND ')}` : '';
    const list = await db.query(
      `SELECT * FROM customer ${whereSql} ORDER BY id DESC LIMIT ? OFFSET ?`,
      [...params, limit, offset]
    );
    const totalRow = await db.queryOne(`SELECT COUNT(*) AS n FROM customer ${whereSql}`, params);
    return { list, total: Number(totalRow.n) };
  },

  async options() {
    const db = getDb();
    return db.query('SELECT id, code, name, short_name, status FROM customer WHERE status = 1 ORDER BY name');
  },

  async findById(id) {
    return getDb().queryOne('SELECT * FROM customer WHERE id = ?', [id]);
  },

  async findByCode(code) {
    return getDb().queryOne('SELECT * FROM customer WHERE code = ?', [code]);
  },

  async create(data) {
    const db = getDb();
    const r = await db.execute(
      `INSERT INTO customer (code, name, short_name, contact, phone, status, remark)
       VALUES (?,?,?,?,?,?,?)`,
      [data.code, data.name, data.shortName ?? null, data.contact ?? null, data.phone ?? null,
        data.status ?? 1, data.remark ?? null]
    );
    return r.insertId;
  },

  async update(id, data) {
    const db = getDb();
    const fields = [];
    const params = [];
    const map = {
      code: 'code', name: 'name', shortName: 'short_name', contact: 'contact',
      phone: 'phone', status: 'status', remark: 'remark',
    };
    for (const [k, col] of Object.entries(map)) {
      if (data[k] !== undefined) {
        fields.push(`${col} = ?`);
        params.push(data[k]);
      }
    }
    if (!fields.length) return 0;
    params.push(id);
    const r = await db.execute(`UPDATE customer SET ${fields.join(', ')} WHERE id = ?`, params);
    return r.affectedRows;
  },

  async remove(id) {
    return getDb().execute('DELETE FROM customer WHERE id = ?', [id]);
  },

  /** 客户被生产单元引用则不允许物理删除 */
  async countUnits(id) {
    const row = await getDb().queryOne(
      'SELECT COUNT(*) AS n FROM customer_color WHERE customer_id = ?',
      [id]
    );
    return Number(row.n);
  },
};

export default customerRepository;
