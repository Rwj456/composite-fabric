/**
 * 机台仓储层：只负责数据访问，不含业务规则。
 * 列表直接带批次统计（批次数/匹数/重量/金额），"未指定机台"单独聚合一行。
 */
import { getDb } from '../../db/index.js';

const NUM_FIELDS = ['id', 'sort', 'status', 'batch_count', 'total_rolls', 'total_weight', 'total_amount'];

function normalize(row) {
  if (!row) return row;
  for (const f of NUM_FIELDS) {
    if (row[f] !== undefined && row[f] !== null) row[f] = Number(row[f]);
  }
  return row;
}

const BATCH_STATS = `
  SELECT m.id AS machine_id,
         COUNT(b.id)                       AS batch_count,
         COALESCE(SUM(b.roll_count), 0)    AS total_rolls,
         COALESCE(SUM(b.total_weight), 0)  AS total_weight,
         COALESCE(SUM(b.total_amount), 0)  AS total_amount
  FROM machine m
  LEFT JOIN grey_fabric_batch b ON b.machine_id = m.id
  GROUP BY m.id`;

export const machineRepository = {
  /** 机台列表（含统计，按 sort/id 排序） */
  async listWithStats() {
    const list = await getDb().query(
      `SELECT m.*, s.batch_count, s.total_rolls, s.total_weight, s.total_amount
       FROM machine m
       LEFT JOIN (${BATCH_STATS}) s ON s.machine_id = m.id
       ORDER BY m.sort ASC, m.id ASC`
    );
    return list.map(normalize);
  },

  /** 未指定机台批次聚合（无机台时返回 null 字段由调用方处理） */
  async unassignedStats() {
    return normalize(await getDb().queryOne(
      `SELECT COUNT(*) AS batch_count,
              COALESCE(SUM(b.roll_count), 0)    AS total_rolls,
              COALESCE(SUM(b.total_weight), 0)  AS total_weight,
              COALESCE(SUM(b.total_amount), 0)  AS total_amount
       FROM grey_fabric_batch b WHERE b.machine_id IS NULL`
    ));
  },

  async options() {
    return getDb().query(
      'SELECT id, name, status FROM machine WHERE status = 1 ORDER BY sort ASC, id ASC'
    );
  },

  async findById(id) {
    return normalize(await getDb().queryOne('SELECT * FROM machine WHERE id = ?', [id]));
  },

  async findByName(name) {
    return normalize(await getDb().queryOne('SELECT * FROM machine WHERE name = ?', [name]));
  },

  async create(data) {
    const r = await getDb().execute(
      'INSERT INTO machine (name, sort, remark) VALUES (?,?,?)',
      [data.name, data.sort ?? 0, data.remark ?? null]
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
    const r = await getDb().execute(`UPDATE machine SET ${fields.join(', ')} WHERE id = ?`, params);
    return r.affectedRows;
  },

  async remove(id) {
    return getDb().execute('DELETE FROM machine WHERE id = ?', [id]);
  },

  /** 引用计数：该机台下的批次数（删除保护） */
  async countBatches(id) {
    const row = await getDb().queryOne(
      'SELECT COUNT(*) AS n FROM grey_fabric_batch WHERE machine_id = ?', [id]
    );
    return Number(row.n);
  },
};

export default machineRepository;
