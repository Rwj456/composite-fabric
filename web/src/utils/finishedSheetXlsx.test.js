/**
 * finishedSheetXlsx 纯函数测试（node --test）。
 * 覆盖：粘贴解析（表头跳过/作废识别）、合计口径（作废剔除）、
 * 导出数据准备（客户筛选/客户×栏段分页/未指定归组）。
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { parsePaste, sumRolls, buildExportData, safeSheetName } from './finishedSheetXlsx.js';

const r = (rollNo, meters, kilograms, isVoid = false, shipGroupId = null) => ({
  rollNo: String(rollNo), meters, kilograms, isVoid, shipGroupId,
});

/* ---------------- parsePaste ---------------- */

test('粘贴解析：Tab/逗号/空格混用、跳过表头', () => {
  const rows = parsePaste('卷号\t米数\t公斤\n1 101 49\n2,98,48.8\n3，99，51');
  assert.equal(rows.length, 3);
  assert.deepEqual(rows[0], { rollNo: '1', meters: 101, kilograms: 49, isVoid: false });
  assert.equal(rows[1].meters, 98);
  assert.equal(rows[2].kilograms, 51);
});

test('粘贴解析：米数非数字视为作废行（需满 3 列）', () => {
  const rows = parsePaste('1\t101\t49\n2\t（作废）\t48');
  assert.equal(rows.length, 2);
  assert.equal(rows[1].isVoid, true);
  assert.equal(rows[1].meters, null);
});

test('粘贴解析：不足三列的行丢弃', () => {
  assert.equal(parsePaste('1\t101\n2 98 48').length, 1);
});

/* ---------------- sumRolls 合计口径 ---------------- */

test('合计剔除作废与缺格行', () => {
  const t = sumRolls([
    r(1, 100, 50), r(2, 200, 100, true), r(3, null, 40), r(4, 50.5, 25.5),
  ]);
  assert.equal(t.n, 2);
  assert.equal(t.m, 150.5);
  assert.equal(t.k, 75.5);
});

/* ---------------- buildExportData ---------------- */

const sampleSheet = () => ({
  title: '测试单', sheetDate: '2026-10-21', note: '说明一行',
  shipGroups: [
    { id: 1, name: '组1', customerId: 1, customerName: '甲客户', customerShortName: '甲' },
    { id: 2, name: '组2', customerId: 2, customerName: '乙客户', customerShortName: '乙' },
    { id: 3, name: '组3', customerId: null },
  ],
  sections: [
    {
      name: '黑白格',
      rolls: [
        r(1, 100, 50, false, 1), r(2, 101, 51, false, 2), r(3, 99, 49, false, 3),
        r(4, 98, 48, true, 1), r(5, 97, 47, false, null),
      ],
    },
    {
      name: '英伦灰',
      rolls: [r(1, 120, 60, false, 1), r(2, 118, 59, false, 2)],
    },
  ],
});

test('整单导出：明细页按客户×栏段分页', () => {
  const data = buildExportData(sampleSheet());
  // 黑白格：甲/乙/未指定(组3+无组) → 3 页；英伦灰：甲/乙 → 2 页
  assert.equal(data.detailSheets.length, 5);
  const names = data.detailSheets.map((d) => d.sheetName).sort();
  assert.deepEqual(names, ['乙-黑白格', '乙-英伦灰', '未指定-黑白格', '甲-黑白格', '甲-英伦灰'].sort());
});

test('整单导出：汇总按品类与按客户小计', () => {
  const data = buildExportData(sampleSheet());
  assert.equal(data.categoryRows.length, 2);
  const bw = data.categoryRows.find((c) => c.name === '黑白格');
  // 有效行：1,2,3,5（4 作废）
  assert.equal(bw.n, 4);
  assert.equal(bw.m, 100 + 101 + 99 + 97);
  assert.equal(data.customerRows.length, 3); // 甲/乙/未指定
  const jia = data.customerRows.find((c) => c.name === '甲客户');
  assert.equal(jia.n, 2); // 黑白格卷1 + 英伦灰卷1
  assert.equal(data.grand.n, 6);
});

test('按客户筛选：只导出选中客户的页', () => {
  const data = buildExportData(sampleSheet(), { selectedCustomerIds: ['1'] });
  assert.equal(data.detailSheets.length, 2);
  assert.ok(data.detailSheets.every((d) => d.customerKey === '1'));
  assert.equal(data.categoryRows.length, 2); // 品类仍保留（范围内行）
  const bw = data.categoryRows.find((c) => c.name === '黑白格');
  assert.equal(bw.n, 1);
  assert.equal(data.customerRows.length, 1);
});

test('按客户筛选：可选未指定（__none__）', () => {
  const data = buildExportData(sampleSheet(), { selectedCustomerIds: ['__none__'] });
  assert.equal(data.detailSheets.length, 1);
  assert.equal(data.detailSheets[0].sheetName, '未指定-黑白格');
  assert.equal(data.detailSheets[0].total.n, 2); // 卷3（组3无客户）+ 卷5（无组）
});

test('作废注记：明细页收集作废卷号', () => {
  const data = buildExportData(sampleSheet(), { selectedCustomerIds: ['1'] });
  const bw = data.detailSheets.find((d) => d.sheetName === '甲-黑白格');
  assert.deepEqual(bw.voidNos, [4]);
});

test('页名清洗去非法字符并截断', () => {
  assert.equal(safeSheetName('甲/乙:黑白格*'), '甲乙黑白格');
  assert.equal(safeSheetName('x'.repeat(40)).length, 28);
  assert.equal(safeSheetName('///'), '未命名');
});

// 回退路径：发货组缺客户名时用「客户<id>」兜底（正常链路应透传 customerName，勿依赖此路径）
test('缺客户名时回退为「客户<id>」', () => {
  const sheet = sampleSheet();
  sheet.shipGroups = sheet.shipGroups.map((g) => ({ ...g, customerName: null, customerShortName: null }));
  const data = buildExportData(sheet, { selectedCustomerIds: ['1'] });
  assert.ok(data.detailSheets.every((d) => d.customerLabel === '客户1'));
  assert.ok(data.detailSheets.every((d) => d.sheetName.startsWith('客户1-')));
  assert.equal(data.customerRows[0].name, '客户1');
});
