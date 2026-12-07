/**
 * 成品细码单仓储层。
 *
 * 四表：finished_sheet（单头）→ finished_sheet_section（栏段）→ finished_sheet_roll（卷行）
 *       + finished_ship_group（发货组，卷行经 ship_group_id 归组）。
 * 写方法统一带 runner 参数（compositeOrder 同款模式）：service 事务内传 tx，否则用全局连接。
 * 保存策略为「整单覆盖式重建」：PUT 时事务内删旧从/行/组再按 sort 重建，行数数百级下简单可靠。
 */
import { getDb } from '../../db/index.js';

function execOf(runner) {
  return (sql, p = []) => (runner ? runner.execute(sql, p) : getDb().execute(sql, p));
}
function queryOf(runner) {
  return (sql, p = []) => (runner ? runner.query(sql, p) : getDb().query(sql, p));
}

export const finishedSheetRepository = {
  /** 分页列表：带每单汇总（栏段数/卷数/米数/公斤，作废行剔除） */
  async list({ keyword, dateFrom, dateTo, customerId, offset, limit }) {
    const db = getDb();
    const where = [];
    const params = [];
    if (keyword) {
      where.push('fs.title LIKE ?');
      params.push(`%${keyword}%`);
    }
    if (dateFrom) { where.push('fs.sheet_date >= ?'); params.push(dateFrom); }
    if (dateTo) { where.push('fs.sheet_date <= ?'); params.push(dateTo); }
    if (customerId) {
      where.push('EXISTS (SELECT 1 FROM finished_ship_group g WHERE g.sheet_id = fs.id AND g.customer_id = ?)');
      params.push(Number(customerId));
    }
    const whereSql = where.length ? `WHERE ${where.join(' AND ')}` : '';

    const list = await db.query(
      `SELECT fs.*,
              COALESCE(sec.section_count, 0) AS section_count,
              COALESCE(rol.roll_count, 0)     AS roll_count,
              COALESCE(rol.total_meters, 0)   AS total_meters,
              COALESCE(rol.total_kg, 0)       AS total_kg
       FROM finished_sheet fs
       LEFT JOIN (
         SELECT sheet_id, COUNT(*) AS section_count
         FROM finished_sheet_section GROUP BY sheet_id
       ) sec ON sec.sheet_id = fs.id
       LEFT JOIN (
         SELECT s.sheet_id,
                COUNT(*)                AS roll_count,
                COALESCE(SUM(r.meters), 0)    AS total_meters,
                COALESCE(SUM(r.kilograms), 0) AS total_kg
         FROM finished_sheet_roll r
         JOIN finished_sheet_section s ON s.id = r.section_id
         WHERE r.is_void = 0
         GROUP BY s.sheet_id
       ) rol ON rol.sheet_id = fs.id
       ${whereSql}
       ORDER BY fs.sheet_date DESC, fs.id DESC
       LIMIT ? OFFSET ?`,
      [...params, limit, offset]
    );
    const totalRow = await db.queryOne(
      `SELECT COUNT(*) AS n FROM finished_sheet fs ${whereSql}`,
      params
    );
    return { list, total: Number(totalRow.n) };
  },

  /** 列表页客户摘要：批量取多单的发货组客户（避免 N+1） */
  async listShipGroupsBySheetIds(sheetIds) {
    if (!sheetIds.length) return [];
    const ph = sheetIds.map(() => '?').join(',');
    return getDb().query(
      `SELECT g.*, c.name AS customer_name, c.short_name AS customer_short_name
       FROM finished_ship_group g
       LEFT JOIN customer c ON c.id = g.customer_id
       WHERE g.sheet_id IN (${ph})
       ORDER BY g.sort, g.id`,
      sheetIds
    );
  },

  async findRaw(id) {
    return getDb().queryOne('SELECT * FROM finished_sheet WHERE id = ?', [id]);
  },

  async findShipGroups(sheetId, runner = null) {
    return queryOf(runner)(
      `SELECT g.*, c.name AS customer_name, c.short_name AS customer_short_name
       FROM finished_ship_group g
       LEFT JOIN customer c ON c.id = g.customer_id
       WHERE g.sheet_id = ?
       ORDER BY g.sort, g.id`,
      [sheetId]
    );
  },

  async findSections(sheetId, runner = null) {
    return queryOf(runner)(
      'SELECT * FROM finished_sheet_section WHERE sheet_id = ? ORDER BY sort, id',
      [sheetId]
    );
  },

  async findRolls(sheetId, runner = null) {
    return queryOf(runner)(
      `SELECT r.* FROM finished_sheet_roll r
       JOIN finished_sheet_section s ON s.id = r.section_id
       WHERE s.sheet_id = ?
       ORDER BY s.sort, s.id, r.sort, r.id`,
      [sheetId]
    );
  },

  async create(data, runner = null) {
    const r = await execOf(runner)(
      `INSERT INTO finished_sheet (title, sheet_date, note, density, customer_color_id, created_by)
       VALUES (?,?,?,?,?,?)`,
      [
        data.title, data.sheetDate, data.note ?? null,
        data.density ?? 1.02, data.customerColorId ?? null, data.createdBy ?? null,
      ]
    );
    return r.insertId;
  },

  async updateHeader(id, data, runner = null) {
    const fields = [];
    const params = [];
    const map = {
      title: 'title', sheetDate: 'sheet_date', note: 'note',
      density: 'density', customerColorId: 'customer_color_id',
    };
    for (const [k, col] of Object.entries(map)) {
      if (data[k] !== undefined) { fields.push(`${col} = ?`); params.push(data[k]); }
    }
    if (!fields.length) return 0;
    params.push(id);
    const r = await execOf(runner)(
      `UPDATE finished_sheet SET ${fields.join(', ')} WHERE id = ?`, params
    );
    return r.affectedRows;
  },

  /** 整单覆盖前清空子表：卷行（经栏段定位）→ 栏段 → 发货组 */
  async deleteChildren(sheetId, runner = null) {
    const exec = execOf(runner);
    await exec(
      'DELETE FROM finished_sheet_roll WHERE section_id IN (SELECT id FROM finished_sheet_section WHERE sheet_id = ?)',
      [sheetId]
    );
    await exec('DELETE FROM finished_sheet_section WHERE sheet_id = ?', [sheetId]);
    await exec('DELETE FROM finished_ship_group WHERE sheet_id = ?', [sheetId]);
  },

  async createShipGroup(data, runner = null) {
    const r = await execOf(runner)(
      'INSERT INTO finished_ship_group (sheet_id, name, customer_id, remark, sort) VALUES (?,?,?,?,?)',
      [data.sheetId, data.name, data.customerId ?? null, data.remark ?? null, data.sort ?? 0]
    );
    return r.insertId;
  },

  async createSection(data, runner = null) {
    const r = await execOf(runner)(
      'INSERT INTO finished_sheet_section (sheet_id, name, section_date, sort) VALUES (?,?,?,?)',
      [data.sheetId, data.name, data.sectionDate ?? null, data.sort ?? 0]
    );
    return r.insertId;
  },

  async createRoll(data, runner = null) {
    const r = await execOf(runner)(
      `INSERT INTO finished_sheet_roll (section_id, roll_no, meters, kilograms, is_void, ship_group_id, sort)
       VALUES (?,?,?,?,?,?,?)`,
      [
        data.sectionId, data.rollNo, data.meters ?? null, data.kilograms ?? null,
        data.isVoid ? 1 : 0, data.shipGroupId ?? null, data.sort ?? 0,
      ]
    );
    return r.insertId;
  },

  /** 删除单据（子表经外键 ON DELETE CASCADE 或下方显式清理，双保险） */
  async remove(id, runner = null) {
    const exec = execOf(runner);
    await exec(
      'DELETE FROM finished_sheet_roll WHERE section_id IN (SELECT id FROM finished_sheet_section WHERE sheet_id = ?)',
      [id]
    );
    await exec('DELETE FROM finished_sheet_section WHERE sheet_id = ?', [id]);
    await exec('DELETE FROM finished_ship_group WHERE sheet_id = ?', [id]);
    return exec('DELETE FROM finished_sheet WHERE id = ?', [id]);
  },
};

export default finishedSheetRepository;
