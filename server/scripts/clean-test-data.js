/**
 * 测试垃圾数据清理：删除历史冒烟测试/集成验证遗留在库里的测试行。
 *
 * 用法：
 *   node scripts/clean-test-data.js --dry-run   # 只报告不删
 *   node scripts/clean-test-data.js             # 先自动备份，再删除
 *
 * 判据（只删明确的测试命名模式，绝不碰真实数据）：
 *   color_code     code LIKE 'TC-%' 或 name LIKE '冒烟测试%'
 *   customer       code LIKE 'CUST-T%' 或 name LIKE '冒烟测试%'
 *   machine        name LIKE '冒烟%'
 *   supplier       name LIKE '冒烟测试%'
 *   finished_sheet title LIKE '冒烟%' 或 '前端验证%'
 *   grey_fabric_batch batch_no LIKE 'GP-T%'/'冒烟%' 或 supplier/remark LIKE '冒烟%'
 *
 * 清理按外键依赖序（子先行）在单事务内执行：
 *   grey_allocation → dyeing_order → brushing_order →
 *   finished_sheet_roll → finished_ship_group → finished_sheet_section → finished_sheet →
 *   customer_color → grey_fabric_batch →（发货组客户置空）→ supplier → customer → color_code → machine
 */
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { DatabaseSync } from 'node:sqlite';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const DATA_DIR = path.join(__dirname, '..', 'data');
const DEFAULT_DB = path.join(DATA_DIR, 'composite_fabric.db');

/* ---------- 判据 ---------- */
const CUSTOMER_RULE = "code LIKE 'CUST-T%' OR name LIKE '冒烟测试%'";
const COLOR_RULE = "code LIKE 'TC-%' OR name LIKE '冒烟测试%'";
const SUPPLIER_RULE = "name LIKE '冒烟测试%'";
const MACHINE_RULE = "name LIKE '冒烟%'";
const SHEET_RULE = "title LIKE '冒烟%' OR title LIKE '前端验证%'";
const BATCH_RULE = "batch_no LIKE 'GP-T%' OR batch_no LIKE '冒烟%' OR supplier LIKE '冒烟测试%' OR remark LIKE '冒烟%'";

const JUNK_UNIT = `customer_id IN (SELECT id FROM customer WHERE ${CUSTOMER_RULE}) OR color_code_id IN (SELECT id FROM color_code WHERE ${COLOR_RULE})`;
const JUNK_SHEET_IDS = `SELECT id FROM finished_sheet WHERE ${SHEET_RULE}`;
const JUNK_UNIT_IDS = `SELECT id FROM customer_color WHERE ${JUNK_UNIT}`;
const JUNK_BATCH_IDS = `SELECT id FROM grey_fabric_batch WHERE ${BATCH_RULE}`;
const JUNK_CUSTOMER_IDS = `SELECT id FROM customer WHERE ${CUSTOMER_RULE}`;
const JUNK_DYEING_IDS = `SELECT id FROM dyeing_order WHERE supplier LIKE '冒烟测试%' OR customer_color_id IN (${JUNK_UNIT_IDS})`;
const JUNK_BRUSHING_IDS = `SELECT id FROM brushing_order WHERE supplier LIKE '冒烟测试%' OR customer_color_id IN (${JUNK_UNIT_IDS})`;

/**
 * 按依赖序的清理步骤（子表在前），依据真实外键图：
 *   shipment←composite_order←brushing_order←dyeing_order←customer_color
 *   brushing_order←dyeing_order；tiedye_order←customer；grey_allocation←customer/customer_color/grey_fabric_batch
 *   finished_sheet_roll←finished_sheet_section←finished_sheet；finished_ship_group←finished_sheet
 */
const STEPS = [
  { table: 'shipment', where: `composite_order_id IN (SELECT id FROM composite_order WHERE customer_color_id IN (${JUNK_UNIT_IDS}))` },
  { table: 'composite_order', where: `customer_color_id IN (${JUNK_UNIT_IDS}) OR brushing_order_id IN (${JUNK_BRUSHING_IDS})` },
  { table: 'tiedye_order', where: `customer_id IN (${JUNK_CUSTOMER_IDS})` },
  { table: 'brushing_order', where: `supplier LIKE '冒烟测试%' OR customer_color_id IN (${JUNK_UNIT_IDS}) OR dyeing_order_id IN (${JUNK_DYEING_IDS})` },
  { table: 'dyeing_order', where: `supplier LIKE '冒烟测试%' OR customer_color_id IN (${JUNK_UNIT_IDS})` },
  { table: 'grey_allocation', where: `grey_batch_id IN (${JUNK_BATCH_IDS}) OR customer_color_id IN (${JUNK_UNIT_IDS}) OR customer_id IN (${JUNK_CUSTOMER_IDS})` },
  { table: 'finished_sheet_roll', where: `section_id IN (SELECT id FROM finished_sheet_section WHERE sheet_id IN (${JUNK_SHEET_IDS}))` },
  { table: 'finished_ship_group', where: `sheet_id IN (${JUNK_SHEET_IDS})` },
  { table: 'finished_sheet_section', where: `sheet_id IN (${JUNK_SHEET_IDS})` },
  { table: 'finished_sheet', where: SHEET_RULE },
  { table: 'customer_color', where: JUNK_UNIT },
  { table: 'grey_fabric_batch', where: BATCH_RULE },
  // 真实单据的发货组若引用垃圾客户 → 置空（组保留，客户变「未指定」），再删客户
  { kind: 'null', table: 'finished_ship_group', where: `customer_id IN (${JUNK_CUSTOMER_IDS})` },
  { table: 'supplier', where: SUPPLIER_RULE },
  { table: 'customer', where: CUSTOMER_RULE },
  { table: 'color_code', where: COLOR_RULE },
  { table: 'machine', where: MACHINE_RULE },
];

/** findTestRows 的报告口径（根表命中，含子表） */
const REPORT_TABLES = [
  ['color_code', COLOR_RULE],
  ['customer', CUSTOMER_RULE],
  ['finished_sheet', SHEET_RULE],
  ['customer_color', JUNK_UNIT],
  ['finished_sheet_section', `sheet_id IN (${JUNK_SHEET_IDS})`],
  ['grey_fabric_batch', BATCH_RULE],
  ['supplier', SUPPLIER_RULE],
  ['machine', MACHINE_RULE],
];

function tableExists(db, name) {
  return db.prepare('SELECT 1 FROM sqlite_master WHERE type=? AND name=?').get('table', name) !== undefined;
}

/**
 * 找出全部测试垃圾行（不修改库）。
 * @returns {{[table: string]: object[]}}
 */
export function findTestRows({ dbPath = DEFAULT_DB } = {}) {
  const db = new DatabaseSync(dbPath, { readOnly: true });
  const hits = {};
  try {
    for (const [table, where] of REPORT_TABLES) {
      if (!tableExists(db, table)) continue;
      const rows = db.prepare(`SELECT * FROM ${table} WHERE ${where}`).all();
      if (rows.length) hits[table] = rows;
    }
  } finally {
    db.close();
  }
  return hits;
}

/**
 * 清理测试垃圾行（单事务，依赖序子先行）。
 * @param {{dbPath?: string, dryRun?: boolean}} opts
 * @returns {{deleted: number, byTable: {[table: string]: number}, dryRun: boolean}}
 */
export function cleanTestData({ dbPath = DEFAULT_DB, dryRun = false } = {}) {
  const db = new DatabaseSync(dbPath);
  const byTable = {};
  let deleted = 0;
  try {
    if (!dryRun) db.exec('BEGIN');
    for (const step of STEPS) {
      if (!tableExists(db, step.table)) continue;
      const n = db.prepare(`SELECT COUNT(*) n FROM ${step.table} WHERE ${step.where}`).get().n;
      if (!n) continue;
      if (step.kind === 'null') {
        byTable[`${step.table}(置空customer_id)`] = n;
        deleted += n;
        if (!dryRun) db.prepare(`UPDATE ${step.table} SET customer_id = NULL WHERE ${step.where}`).run();
      } else {
        byTable[step.table] = n;
        deleted += n;
        if (!dryRun) db.prepare(`DELETE FROM ${step.table} WHERE ${step.where}`).run();
      }
    }
    if (!dryRun) db.exec('COMMIT');
  } catch (e) {
    if (!dryRun) { try { db.exec('ROLLBACK'); } catch { /* ignore */ } }
    throw e;
  } finally {
    db.close();
  }
  return { deleted, byTable, dryRun };
}

/* CLI 入口 */
const isMain = process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url);
if (isMain) {
  const dryRun = process.argv.includes('--dry-run');
  const report = findTestRows({});
  console.log('测试垃圾数据预览：');
  for (const [table, rows] of Object.entries(report)) {
    console.log(`  ${table}: ${rows.length} 行`);
    for (const r of rows.slice(0, 5)) console.log(`    - id=${r.id ?? r.sheet_id ?? '?'} ${JSON.stringify(r).slice(0, 100)}`);
    if (rows.length > 5) console.log(`    … 共 ${rows.length} 行`);
  }
  if (!Object.keys(report).length) {
    console.log('  （无）');
    process.exit(0);
  }
  if (dryRun) {
    console.log('\n--dry-run：未做任何删除。');
    process.exit(0);
  }
  const { createBackup } = await import('./backup.js');
  const bk = await createBackup({});
  console.log(`\n清理前已备份：${bk.dir}`);
  const res = cleanTestData({});
  console.log(`✅ 已删除 ${res.deleted} 行测试垃圾：`);
  for (const [t, n] of Object.entries(res.byTable)) console.log(`   ${t}: ${n}`);
}
