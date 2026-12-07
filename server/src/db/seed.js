/**
 * 种子数据：演示账号 + 一套可跑通全链路的业务样例。
 * 幂等：重复执行不会重复插入（按唯一键先查后插）。
 * 用法： node src/db/seed.js
 */
import bcrypt from 'bcryptjs';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { getDb, closeDb } from './index.js';
import logger from '../utils/logger.js';
import { round } from '../utils/http.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));

async function main() {
  const db = getDb();

  // ---------- 1. 演示账号 ----------
  const users = [
    { username: 'admin', password: 'admin123', display: '系统管理员', role: 'admin' },
    { username: 'operator', password: 'operator123', display: '车间操作员', role: 'operator' },
    { username: 'viewer', password: 'viewer123', display: '只读访客', role: 'viewer' },
  ];
  for (const u of users) {
    const exists = await db.queryOne('SELECT id FROM app_user WHERE username = ?', [u.username]);
    if (!exists) {
      const hash = bcrypt.hashSync(u.password, 10);
      await db.execute(
        'INSERT INTO app_user (username, password_hash, display_name, role, status) VALUES (?,?,?,?,1)',
        [u.username, hash, u.display, u.role]
      );
      logger.info('seed user created', { username: u.username, role: u.role });
    }
  }

  // 若已有客户数据则跳过业务样例（保持幂等）
  const ccCount = await db.queryOne('SELECT COUNT(*) AS n FROM customer');
  if (Number(ccCount.n) > 0) {
    logger.info('业务样例已存在，跳过', { customers: Number(ccCount.n) });
    return;
  }

  // ---------- 2. 客户 ----------
  const customers = [
    ['CUST-001', '杭州春晖家纺有限公司', '春晖', '王经理', '13800000001'],
    ['CUST-002', '义乌锦程布业', '锦程', '李经理', '13800000002'],
    ['CUST-003', '苏州华绸纺织', '华绸', '赵经理', '13800000003'],
  ];
  const customerIds = {};
  for (const [code, name, short, contact, phone] of customers) {
    const r = await db.execute(
      'INSERT INTO customer (code, name, short_name, contact, phone, status) VALUES (?,?,?,?,?,1)',
      [code, name, short, contact, phone]
    );
    customerIds[code] = r.insertId;
  }

  // ---------- 3. 色号 ----------
  const colors = [
    ['XL-101', '藏青', '深色系'],
    ['XL-102', '米白', '浅色系'],
    ['XL-201', '酒红', '红色系'],
    ['XL-305', '雾灰', '中性色系'],
  ];
  const colorIds = {};
  for (const [code, name, category] of colors) {
    const r = await db.execute(
      'INSERT INTO color_code (code, name, category, source_file, status) VALUES (?,?,?,?,1)',
      [code, name, category, '色号卡-2026Q3.xlsx']
    );
    colorIds[code] = r.insertId;
  }

  // ---------- 4. 生产单元（客户 × 色号） ----------
  const units = [
    ['CUST-001', 'XL-101', '门幅150，色差ΔE<1'],
    ['CUST-001', 'XL-102', null],
    ['CUST-002', 'XL-101', '同XL-101，客户指定加柔'],
    ['CUST-002', 'XL-201', null],
    ['CUST-003', 'XL-305', '克重要求 260g/m²'],
  ];
  const unitIds = {};
  for (const [c, col, remark] of units) {
    const r = await db.execute(
      'INSERT INTO customer_color (customer_id, color_code_id, demand_remark, status) VALUES (?,?,?,0)',
      [customerIds[c], colorIds[col], remark]
    );
    unitIds[`${c}|${col}`] = r.insertId;
  }

  // ---------- 5. 白胚批次 ----------
  const batches = [
    ['GP20261001-001', '盛泽胚布厂', 18.5, 160, 220, 40, 1320.0, '2026-10-01'],
    ['GP20261003-002', '柯桥坯布贸易', 17.2, 155, 230, 30, 966.0, '2026-10-03'],
    ['GP20261007-003', '盛泽胚布厂', 19.0, 165, 210, 50, 1600.0, '2026-10-07'],
  ];
  const batchIds = {};
  for (const [no, supplier, price, width, gram, rolls, weight, date] of batches) {
    const amount = round(price * weight, 2);
    const r = await db.execute(
      `INSERT INTO grey_fabric_batch
        (batch_no, supplier, unit_price, width, gram_weight, roll_count, total_weight, total_amount, purchase_date, status)
       VALUES (?,?,?,?,?,?,?,?,?,0)`,
      [no, supplier, price, width, gram, rolls, weight, amount, date]
    );
    batchIds[no] = r.insertId;
  }

  // ---------- 6. 白胚分配（按匹数） ----------
  // unit_weight = 批次总重量 / 批次总匹数
  const allocations = [
    ['GP20261001-001', 'CUST-001|XL-101', 15, '张三'],
    ['GP20261001-001', 'CUST-002|XL-101', 12, '张三'],
    ['GP20261001-001', 'CUST-001|XL-102', 8, '李四'],
    ['GP20261003-002', 'CUST-001|XL-101', 10, '张三'],
    ['GP20261003-002', 'CUST-002|XL-201', 12, '王五'],
    ['GP20261007-003', 'CUST-003|XL-305', 20, '李四'],
  ];
  const batchInfo = Object.fromEntries(
    batches.map(([no, , , , , rolls, weight]) => [no, { rolls, weight }])
  );
  for (const [batchNo, unitKey, rolls, operator] of allocations) {
    const b = batchInfo[batchNo];
    const unitWeight = round(b.weight / b.rolls, 4);
    const allocated = round(unitWeight * rolls, 3);
    await db.execute(
      `INSERT INTO grey_allocation
        (grey_batch_id, customer_color_id, roll_count, unit_weight, allocated_weight, operator)
       VALUES (?,?,?,?,?,?)`,
      [batchIds[batchNo], unitIds[unitKey], rolls, unitWeight, allocated, operator]
    );
  }

  // 更新批次状态（部分分配 / 已分配完）
  for (const [no, , , , , rolls] of batches) {
    const allocatedRolls = allocations
      .filter((a) => a[0] === no)
      .reduce((s, a) => s + a[2], 0);
    const status = allocatedRolls === 0 ? 0 : allocatedRolls >= rolls ? 2 : 1;
    await db.execute('UPDATE grey_fabric_batch SET status = ? WHERE id = ?', [status, batchIds[no]]);
  }

  // ---------- 7. 印染工单（含一个跨批次归集的单元） ----------
  const dyeings = [
    { unitKey: 'CUST-001|XL-101', supplier: '恒彩印染', price: 6.8, width: 158, date: '2026-10-05', status: 2 },
    { unitKey: 'CUST-002|XL-101', supplier: '恒彩印染', price: 7.0, width: 156, date: '2026-10-05', status: 2 },
    { unitKey: 'CUST-001|XL-102', supplier: '明辉染整', price: 6.2, width: 152, date: '2026-10-06', status: 1 },
    { unitKey: 'CUST-003|XL-305', supplier: '明辉染整', price: 6.5, width: 164, date: '2026-10-08', status: 0 },
  ];
  const dyeingIds = {};
  for (let i = 0; i < dyeings.length; i++) {
    const d = dyeings[i];
    const unitId = unitIds[d.unitKey];
    const grey = await db.queryOne(
      'SELECT COALESCE(SUM(allocated_weight),0) AS w FROM grey_allocation WHERE customer_color_id = ?',
      [unitId]
    );
    const orderNo = `YR2026100${5 + (i % 3)}-${String(i + 1).padStart(3, '0')}`;
    const r = await db.execute(
      `INSERT INTO dyeing_order
        (order_no, customer_color_id, supplier, unit_price, width, input_weight, dyeing_date, status)
       VALUES (?,?,?,?,?,?,?,?)`,
      [orderNo, unitId, d.supplier, d.price, d.width, round(Number(grey.w), 3), d.date, d.status]
    );
    dyeingIds[d.unitKey] = r.insertId;
    if (d.status > 0) {
      await db.execute('UPDATE customer_color SET status = 1 WHERE id = ?', [unitId]);
    }
  }

  // ---------- 8. 摇绒工单（含损耗与加工费计算） ----------
  const brushings = [
    { unitKey: 'CUST-001|XL-101', supplier: '顺发摇绒', width: 155, gram: 260, rolls: 20, unitPrice: 3.2, output: 455.2, date: '2026-10-07', status: 2 },
    { unitKey: 'CUST-002|XL-101', supplier: '顺发摇绒', width: 154, gram: 255, rolls: 12, unitPrice: 3.2, output: 372.5, date: '2026-10-07', status: 2 },
    { unitKey: 'CUST-002|XL-201', supplier: '佳美摇绒', width: 158, gram: 250, rolls: 12, unitPrice: 3.5, output: 380.0, date: '2026-10-08', status: 1 },
  ];
  for (let i = 0; i < brushings.length; i++) {
    const b = brushings[i];
    const unitId = unitIds[b.unitKey];
    const grey = Number(
      (await db.queryOne(
        'SELECT COALESCE(SUM(allocated_weight),0) AS w FROM grey_allocation WHERE customer_color_id = ?',
        [unitId]
      )).w
    );
    const lossWeight = round(grey - b.output, 3);
    const lossRate = grey === 0 ? null : round((grey - b.output) / grey, 4);
    const fee = round(b.unitPrice * b.output, 2);
    const orderNo = `YRRO2026100${7 + (i % 2)}-${String(i + 1).padStart(3, '0')}`;
    await db.execute(
      `INSERT INTO brushing_order
        (order_no, dyeing_order_id, customer_color_id, supplier, width, gram_weight, roll_count,
         output_weight, unit_price, processing_fee, loss_weight, loss_rate, brushing_date, status)
       VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?)`,
      [
        orderNo, dyeingIds[b.unitKey] ?? null, unitId, b.supplier, b.width, b.gram, b.rolls,
        b.output, b.unitPrice, fee, lossWeight, lossRate, b.date, b.status,
      ]
    );
    if (b.status === 2) {
      await db.execute('UPDATE customer_color SET status = 2 WHERE id = ?', [unitId]);
    }
  }

  logger.info('种子数据写入完成', {
    customers: customers.length,
    colors: colors.length,
    units: units.length,
    batches: batches.length,
    allocations: allocations.length,
    dyeings: dyeings.length,
    brushings: brushings.length,
  });
}

main()
  .then(async () => {
    await closeDb();
    process.exit(0);
  })
  .catch(async (err) => {
    logger.error('seed 失败', { error: err.message, stack: err.stack });
    await closeDb();
    process.exit(1);
  });
