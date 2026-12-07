/**
 * 色号仓储层
 */
import { getDb } from '../../db/index.js';

export const colorCodeRepository = {
  async list({ keyword, category, status, customerId, offset, limit }) {
    const db = getDb();
    const where = [];
    const params = [];
    if (keyword) {
      where.push('(col.code LIKE ? OR col.name LIKE ?)');
      const kw = `%${keyword}%`;
      params.push(kw, kw);
    }
    if (category) {
      where.push('col.category = ?');
      params.push(category);
    }
    if (status !== undefined && status !== null && status !== '') {
      where.push('col.status = ?');
      params.push(Number(status));
    }
    if (customerId) {
      where.push('EXISTS (SELECT 1 FROM customer_color cc WHERE cc.color_code_id = col.id AND cc.customer_id = ?)');
      params.push(Number(customerId));
    }
    const whereSql = where.length ? `WHERE ${where.join(' AND ')}` : '';

    const list = await db.query(
      `SELECT col.*,
              (SELECT COUNT(*) FROM customer_color cc WHERE cc.color_code_id = col.id) AS unit_count
       FROM color_code col ${whereSql} ORDER BY col.id DESC LIMIT ? OFFSET ?`,
      [...params, limit, offset]
    );
    const totalRow = await db.queryOne(`SELECT COUNT(*) AS n FROM color_code col ${whereSql}`, params);
    return { list, total: Number(totalRow.n) };
  },

  async options() {
    return getDb().query('SELECT id, code, name, category, status FROM color_code WHERE status = 1 ORDER BY code');
  },

  async categories() {
    return getDb().query(
      "SELECT DISTINCT category FROM color_code WHERE category IS NOT NULL AND category <> '' ORDER BY category"
    );
  },

  async findById(id) {
    return getDb().queryOne('SELECT * FROM color_code WHERE id = ?', [id]);
  },

  async findByCode(code) {
    return getDb().queryOne('SELECT * FROM color_code WHERE code = ?', [code]);
  },

  async create(data) {
    const db = getDb();
    const r = await db.execute(
      `INSERT INTO color_code (code, name, category, source_file, status, remark)
       VALUES (?,?,?,?,?,?)`,
      [data.code, data.name ?? null, data.category ?? null, data.sourceFile ?? null, data.status ?? 1, data.remark ?? null]
    );
    return r.insertId;
  },

  async update(id, data) {
    const db = getDb();
    const fields = [];
    const params = [];
    const map = { code: 'code', name: 'name', category: 'category', sourceFile: 'source_file', status: 'status', remark: 'remark' };
    for (const [k, col] of Object.entries(map)) {
      if (data[k] !== undefined) {
        fields.push(`${col} = ?`);
        params.push(data[k]);
      }
    }
    if (!fields.length) return 0;
    params.push(id);
    const r = await db.execute(`UPDATE color_code SET ${fields.join(', ')} WHERE id = ?`, params);
    return r.affectedRows;
  },

  async countUnits(id) {
    const row = await getDb().queryOne(
      'SELECT COUNT(*) AS n FROM customer_color WHERE color_code_id = ?', [id]
    );
    return Number(row.n);
  },
};

export default colorCodeRepository;
