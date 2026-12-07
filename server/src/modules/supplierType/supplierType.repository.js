/**
 * 供应商类型仓储层：只负责数据访问，不含业务规则。
 */
import { getDb } from '../../db/index.js';

const NUM_FIELDS = ['id', 'sort', 'status'];

function normalize(row) {
  if (!row) return row;
  for (const f of NUM_FIELDS) {
    if (row[f] !== undefined && row[f] !== null) row[f] = Number(row[f]);
  }
  return row;
}

export const supplierTypeRepository = {
  async list() {
    return (await getDb().query(
      'SELECT * FROM supplier_type ORDER BY sort ASC, id ASC'
    )).map(normalize);
  },

  async findById(id) {
    return normalize(await getDb().queryOne('SELECT * FROM supplier_type WHERE id = ?', [id]));
  },

  async findByCode(code) {
    return normalize(await getDb().queryOne('SELECT * FROM supplier_type WHERE code = ?', [code]));
  },

  async findByName(name) {
    return normalize(await getDb().queryOne('SELECT * FROM supplier_type WHERE name = ?', [name]));
  },

  async create(data) {
    const r = await getDb().execute(
      'INSERT INTO supplier_type (code, name, sort, remark) VALUES (?,?,?,?)',
      [data.code, data.name, data.sort ?? 0, data.remark ?? null]
    );
    return r.insertId;
  },

  async update(id, data) {
    const fields = [];
    const params = [];
    const map = { name: 'name', sort: 'sort', status: 'status', remark: 'remark' };
    for (const [k, col] of Object.entries(map)) {
      if (data[k] !== undefined) {
        fields.push(`${col} = ?`);
        params.push(data[k]);
      }
    }
    if (!fields.length) return 0;
    params.push(id);
    const r = await getDb().execute(`UPDATE supplier_type SET ${fields.join(', ')} WHERE id = ?`, params);
    return r.affectedRows;
  },

  async remove(id) {
    return getDb().execute('DELETE FROM supplier_type WHERE id = ?', [id]);
  },

  /** 引用计数：该类型下的供应商数量（删除保护） */
  async countSuppliers(id) {
    const row = await getDb().queryOne(
      'SELECT COUNT(*) AS n FROM supplier WHERE supplier_type_id = ?', [id]
    );
    return Number(row.n);
  },
};

export default supplierTypeRepository;
