/**
 * finishedSheetCheck 纯函数测试（node --test）。
 * 断言口径逐条对照原工具 ximadan.html 的 checkCat/checkGlobal：
 * 阈值保真（米重比突变 0.35、数值重复密度 0.12、公斤离群 z>3 且偏差>0.25、
 * 回卷假跳号排除、小数点区间、大小卷 1.9×/0.35×、米重比限量 3 条）。
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { checkSection, checkGlobal } from './finishedSheetCheck.js';

const r = (rollNo, meters, kilograms, isVoid = false) => ({
  rollNo: String(rollNo), meters, kilograms, isVoid,
});
const find = (issues, tag) => issues.filter((i) => i.tag === tag);
const has = (issues, tag) => find(issues, tag).length > 0;

/* ---------------- 1. 卷号连续性 ---------------- */

test('重号：同栏段卷号重复报 err', () => {
  const out = checkSection([r(1, 101, 49), r(2, 98, 48.8), r(1, 99, 51)]);
  const hits = find(out, '重号');
  assert.equal(hits.length, 1);
  assert.equal(hits[0].level, 'err');
  assert.equal(hits[0].rowIdx, 2);
  assert.equal(hits[0].field, 'no');
  assert.match(hits[0].msg, /重复出现/);
});

test('跳号：连续序列断档报 warn', () => {
  const out = checkSection([r(1, 100, 49), r(2, 101, 50), r(5, 99, 48)]);
  const hits = find(out, '跳号');
  assert.equal(hits.length, 1);
  assert.equal(hits[0].level, 'warn');
  assert.match(hits[0].msg, /2.*5/);
  assert.match(hits[0].msg, /跳过 2 个号/);
});

test('回卷换栏：102→7 的假跳号被排除，且提示换栏', () => {
  const out = checkSection([
    r(100, 101, 49), r(101, 98, 48.8), r(102, 99, 51),
    r(7, 101, 49), r(8, 98, 48.8), r(9, 99, 51),
  ]);
  assert.equal(has(out, '跳号'), false);
  const back = find(out, '换栏');
  assert.equal(back.length, 1);
  assert.equal(back[0].level, 'info');
});

test('首卷非 1 报 info 起始', () => {
  const out = checkSection([r(5, 100, 49), r(6, 101, 50)]);
  const hits = find(out, '起始');
  assert.equal(hits.length, 1);
  assert.equal(hits[0].level, 'info');
  assert.match(hits[0].msg, /5/);
});

test('作废行不参与连续性判断（不造假跳号）', () => {
  const out = checkSection([
    r(1, 100, 49), r(2, 101, 50), r(4, 99, 48, true), r(3, 98, 51),
  ]);
  assert.equal(has(out, '跳号'), false);
  assert.equal(has(out, '重号'), false);
});

/* ---------------- 2. 重复登记 / 数值重复 ---------------- */

test('三元组（卷号,米,公斤）完全重复报 err 重复登记', () => {
  const out = checkSection([r(7, 101, 49), r(8, 98, 48.8), r(7, 101, 49)]);
  const hits = find(out, '重复登记');
  assert.equal(hits.length, 1);
  assert.equal(hits[0].level, 'err');
  assert.equal(hits[0].rowIdx, 2);
});

test('仅米/公斤相同且密度低不提示', () => {
  // 11 行有效，仅 1 对（卷 1 与卷 11）米/公斤相同 → 密度 1/11≈0.09 < 0.12
  const rows = [];
  for (let i = 1; i <= 10; i++) rows.push(r(i, 100 + i, 40 + i));
  rows.push(r(11, 101, 41));
  assert.equal(has(checkSection(rows), '数值重复'), false);
});

test('数值重复密度 >0.12 时提示 info', () => {
  const out = checkSection([
    r(1, 101, 49), r(2, 101, 49), r(3, 98, 48.8), r(4, 99, 51), r(5, 97, 47),
  ]);
  const hits = find(out, '数值重复');
  assert.equal(hits.length, 1);
  assert.equal(hits[0].level, 'info');
});

test('换栏处上一栏末行与尾栏首行数值全同报 warn 疑似重登', () => {
  const out = checkSection([
    r(102, 100, 50), r(103, 100, 47.3), r(7, 100, 47.3),
  ]);
  const hits = find(out, '疑似重登');
  assert.equal(hits.length, 1);
  assert.equal(hits[0].level, 'warn');
  assert.equal(hits[0].rowIdx, 1);
});

/* ---------------- 3. 缺格 / 作废 ---------------- */

test('只填米数或只填公斤报 warn 缺格', () => {
  const out = checkSection([r(1, 100, null), r(2, null, 49), r(3, 98, 51)]);
  const hits = find(out, '缺格');
  assert.equal(hits.length, 2);
  assert.equal(hits[0].level, 'warn');
});

test('作废行仍填数报 info 作废，空作废行不报', () => {
  const out = checkSection([r(1, 100, 49, true), r(2, null, null, true)]);
  const hits = find(out, '作废');
  assert.equal(hits.length, 1);
  assert.equal(hits[0].level, 'info');
});

/* ---------------- 4. 离群 / 米重比 ---------------- */

test('公斤离群：z>3 且米重比偏差>25% 报 warn', () => {
  const rows = [];
  for (let i = 1; i <= 15; i++) rows.push(r(i, 100, 50));
  rows.push(r(16, 96, 4.9));
  const hits = find(checkSection(rows), '公斤离群');
  assert.equal(hits.length, 1);
  assert.equal(hits[0].level, 'warn');
  assert.equal(hits[0].field, 'k');
});

test('米重比突变：偏差>35% 报 warn 并反推是公斤错', () => {
  const rows = [];
  for (let i = 1; i <= 15; i++) rows.push(r(i, 100, 50));
  rows.push(r(16, 96, 4.9));
  const hits = find(checkSection(rows), '米重比');
  assert.equal(hits.length, 1);
  assert.equal(hits[0].level, 'warn');
  assert.equal(hits[0].field, 'k');
  assert.match(hits[0].fix, /49/);
});

test('米重比突变：米数错时反推米数（field m）', () => {
  // 米数 20 疑似少录一位；公斤 50 与全栏一致 → mTrust 成立、kTrust 不成立
  const rows = [];
  for (let i = 1; i <= 20; i++) rows.push(r(i, 100, 50));
  rows.push(r(21, 20, 50));
  const hits = find(checkSection(rows), '米重比');
  assert.equal(hits.length, 1);
  assert.equal(hits[0].field, 'm');
  assert.match(hits[0].fix, /米数应为/);
});

test('米重比异常限量最多 3 条', () => {
  const rows = [];
  for (let i = 1; i <= 10; i++) rows.push(r(i, 100, 50));
  rows.push(r(11, 96, 4.9), r(12, 96, 4.9), r(13, 96, 4.9), r(14, 96, 4.9));
  const hits = find(checkSection(rows), '米重比');
  assert.equal(hits.length, 3);
});

test('大小卷：米重比正常但公斤 >1.9 倍均值仅 info', () => {
  const rows = [];
  for (let i = 1; i <= 5; i++) rows.push(r(i, 100, 50));
  rows.push(r(6, 300, 150));
  const hits = find(checkSection(rows), '大小卷');
  assert.equal(hits.length, 1);
  assert.equal(hits[0].level, 'info');
});

/* ---------------- 5. 小数点疑似移位 ---------------- */

test('公斤过小（0.5<k<8）报 warn 小数点', () => {
  const hits = find(checkSection([r(1, 100, 4)]), '小数点');
  assert.equal(hits.length, 1);
  assert.equal(hits[0].field, 'k');
  assert.equal(hits[0].level, 'warn');
  assert.match(hits[0].msg, /40/);
});

test('公斤过大（k>200）报 warn 小数点', () => {
  const hits = find(checkSection([r(1, 100, 250)]), '小数点');
  assert.equal(hits.length, 1);
  assert.equal(hits[0].field, 'k');
  assert.match(hits[0].msg, /25/);
});

test('米数过小（3<m<30）与过大（m>400）报 warn 小数点', () => {
  const out = checkSection([r(1, 20, 49), r(2, 450, 49)]);
  const hits = find(out, '小数点');
  assert.equal(hits.length, 2);
  assert.ok(hits.every((h) => h.field === 'm' && h.level === 'warn'));
});

test('正常范围不报小数点', () => {
  assert.equal(has(checkSection([r(1, 100, 50)]), '小数点'), false);
});

/* ---------------- 6. checkGlobal 栏段间 ---------------- */

test('同品名两栏段卷号重叠报 warn', () => {
  const out = checkGlobal([
    { name: '黑白格', rolls: [r(1, 100, 49), r(2, 101, 50), r(3, 99, 48)] },
    { name: '黑白格（10.18）', rolls: [r(3, 100, 49), r(4, 98, 51)] },
  ]);
  const hits = find(out, '卷号重叠');
  assert.equal(hits.length, 1);
  assert.equal(hits[0].level, 'warn');
  assert.match(hits[0].msg, /3/);
});

test('同品名两栏段卷号首尾相接报 info 可接续', () => {
  const out = checkGlobal([
    { name: '黑白格', rolls: [r(1, 100, 49), r(2, 101, 50), r(3, 99, 48)] },
    { name: '黑白格（10.18）', rolls: [r(4, 100, 49), r(5, 98, 51)] },
  ]);
  const hits = find(out, '可接续');
  assert.equal(hits.length, 1);
  assert.equal(hits[0].level, 'info');
});

test('归一化后不同名的栏段不报重叠（带宽/日期括号区分品种）', () => {
  const out = checkGlobal([
    { name: '初见黄-黑（10.17）', rolls: [r(1, 100, 49), r(2, 101, 50)] },
    { name: '初见黄黑（宽）（10.18）', rolls: [r(1, 100, 49), r(2, 101, 50)] },
  ]);
  assert.equal(has(out, '卷号重叠'), false);
});

test('作废行不参与栏段间卷号比较', () => {
  const out = checkGlobal([
    { name: '黑白格', rolls: [r(1, 100, 49), r(2, 101, 50), r(3, 99, 48)] },
    { name: '黑白格（10.18）', rolls: [r(3, 100, 49, true), r(4, 98, 51)] },
  ]);
  assert.equal(has(out, '卷号重叠'), false);
});
