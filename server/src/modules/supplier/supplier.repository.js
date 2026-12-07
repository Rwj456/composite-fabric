/**
 * 供应商仓储层：只负责数据访问，不含业务规则。
 */
import { getDb } from '../../db/index.js';

const NUM_FIELDS = ['id', 'status', 'supplier_type_id'];

function normalize(row) {
  if (!row) return row;
  for (const f of NUM_FIELDS) {
    if (row[f] !== undefined && row[f] !== null) row[f] = Number(row[f]);
  }
  return row;
}

export const supplierRepository = {
  async list({ keyword, status, typeId, offset, limit }) {
    const db = getDb();
    const where = [];
    const params = [];
    if (keyword) {
      where.push('(s.name LIKE ? OR s.contact LIKE ? OR s.phone LIKE ? OR s.remark LIKE ?)');
      const kw = `%${keyword}%`;
      params.push(kw, kw, kw, kw);
    }
    if (status !== undefined && status !== null && status !== '') {
      where.push('s.status = ?');
      params.push(Number(status));
    }
    if (typeId !== undefined && typeId !== null && typeId !== '') {
      where.push('s.supplier_type_id = ?');
      params.push(Number(typeId));
    }
    const whereSql = where.length ? `WHERE ${where.join(' AND ')}` : '';
    const list = await db.query(
      `SELECT s.*, st.name AS type_name, st.code AS type_code
       FROM supplier s
       LEFT JOIN supplier_type st ON st.id = s.supplier_type_id
       ${whereSql} ORDER BY s.id DESC LIMIT ? OFFSET ?`,
      [...params, limit, offset]
    );
    const totalRow = await db.queryOne(
      `SELECT COUNT(*) AS n FROM supplier s ${whereSql}`, params
    );
    return { list: list.map(normalize), total: Number(totalRow.n) };
  },

  /** 供应商下拉：启用项；传 code 时仅返回该类型（业务环节过滤锚点为稳定 code） */
  async options(code) {
    const db = getDb();
    const where = ['s.status = 1'];
    const params = [];
    if (code) {
      where.push('st.code = ?');
      params.push(code);
    }
    return db.query(
      `SELECT s.id, s.name, s.contact, s.phone, s.status, s.supplier_type_id, st.code AS type_code
       FROM supplier s
       LEFT JOIN supplier_type st ON st.id = s.supplier_type_id
       WHERE ${where.join(' AND ')}
       ORDER BY s.name`,
      params
    );
  },

  async findById(id) {
    return normalize(await getDb().queryOne(
      `SELECT s.*, st.name AS type_name, st.code AS type_code
       FROM supplier s
       LEFT JOIN supplier_type st ON st.id = s.supplier_type_id
       WHERE s.id = ?`,
      [id]
    ));
  },

  async findByName(name) {
    return normalize(await getDb().queryOne('SELECT * FROM supplier WHERE name = ?', [name]));
  },

  async create(data) {
    const db = getDb();
    const r = await db.execute(
      `INSERT INTO supplier (name, contact, phone, status, remark, supplier_type_id)
       VALUES (?,?,?,?,?,?)`,
      [data.name, data.contact ?? null, data.phone ?? null, data.status ?? 1,
        data.remark ?? null, data.supplierTypeId ?? null]
    );
    return r.insertId;
  },

  async update(id, data) {
    const db = getDb();
    const fields = [];
    const params = [];
    const map = {
      name: 'name', contact: 'contact', phone: 'phone', status: 'status', remark: 'remark',
      supplierTypeId: 'supplier_type_id',
    };
    for (const [k, col] of Object.entries(map)) {
      if (data[k] !== undefined) {
        fields.push(`${col} = ?`);
        params.push(data[k]);
      }
    }
    if (!fields.length) return 0;
    params.push(id);
    const r = await db.execute(`UPDATE supplier SET ${fields.join(', ')} WHERE id = ?`, params);
    return r.affectedRows;
  },

  async remove(id) {
    return getDb().execute('DELETE FROM supplier WHERE id = ?', [id]);
  },

  /** 供应商被坯布批次引用（按名称匹配）则不允许物理删除 */
  async countBatches(name) {
    const row = await getDb().queryOne(
      'SELECT COUNT(*) AS n FROM grey_fabric_batch WHERE supplier = ?',
      [name]
    );
    return Number(row.n);
  },
};

export default supplierRepository;
