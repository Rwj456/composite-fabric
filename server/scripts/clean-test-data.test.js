/**
 * clean-test-data.js 单元测试（node:test）。
 * 运行： node --test scripts/clean-test-data.test.js
 */
import { test, describe, beforeEach, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { findTestRows, cleanTestData } from './clean-test-data.js';

let tmp;
let dbPath;

/** 造库：每个表 2 条真实 + 2 条测试垃圾，并带外键子表（引用垃圾行） */
function makeDb() {
  const db = new DatabaseSync(dbPath);
  db.exec(`CREATE TABLE color_code (id INTEGER PRIMARY KEY AUTOINCREMENT, code TEXT, name TEXT, created_at TEXT);
           CREATE TABLE customer (id INTEGER PRIMARY KEY AUTOINCREMENT, code TEXT, name TEXT, created_at TEXT);
           CREATE TABLE finished_sheet (id INTEGER PRIMARY KEY AUTOINCREMENT, title TEXT, created_by TEXT);
           CREATE TABLE customer_color (id INTEGER PRIMARY KEY AUTOINCREMENT, customer_id INTEGER REFERENCES customer(id), color_code_id INTEGER REFERENCES color_code(id));
           CREATE TABLE dyeing_order (id INTEGER PRIMARY KEY AUTOINCREMENT, customer_color_id INTEGER REFERENCES customer_color(id), supplier TEXT);
           CREATE TABLE brushing_order (id INTEGER PRIMARY KEY AUTOINCREMENT, dyeing_order_id INTEGER REFERENCES dyeing_order(id), customer_color_id INTEGER REFERENCES customer_color(id), supplier TEXT);
           CREATE TABLE finished_sheet_section (id INTEGER PRIMARY KEY AUTOINCREMENT, sheet_id INTEGER REFERENCES finished_sheet(id), name TEXT);`);
  db.exec(`INSERT INTO color_code (code,name) VALUES ('XL-901','真实藏青'),('XL-902','真实米白'),('TC-1111111','冒烟测试色'),('TC-2222222','冒烟测试色');
           INSERT INTO customer (code,name) VALUES ('REAL-A','真实客户甲'),('JMS','家木森'),('CUST-T1111111','冒烟测试客户1111111'),('CUST-T2222222','冒烟测试客户2222222');
           INSERT INTO finished_sheet (title,created_by) VALUES ('真实细码单','admin'),('冒烟细码单','admin'),('冒烟细码单 副本','admin');
           INSERT INTO customer_color (customer_id,color_code_id) VALUES (2,1),(2,2),(3,3),(4,4);
           INSERT INTO finished_sheet_section (sheet_id,name) VALUES (1,'真实栏段'),(2,'冒烟栏段'),(3,'冒烟栏段2');
           INSERT INTO dyeing_order (customer_color_id,supplier) VALUES (1,'恒彩印染'),(3,'冒烟测试印染厂');
           INSERT INTO brushing_order (dyeing_order_id,customer_color_id,supplier) VALUES (1,1,'顺发摇绒'),(2,3,'冒烟测试摇绒厂');`);
  db.close();
}

function rows(table) {
  const db = new DatabaseSync(dbPath, { readOnly: true });
  const r = db.prepare(`SELECT * FROM ${table} ORDER BY id`).all();
  db.close();
  return r;
}

beforeEach(() => {
  tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'clean-'));
  dbPath = path.join(tmp, 'test.db');
  makeDb();
});
afterEach(() => fs.rmSync(tmp, { recursive: true, force: true }));

describe('findTestRows', () => {
  test('找出各表的测试垃圾行，不碰真实数据', () => {
    const hits = findTestRows({ dbPath });
    assert.deepEqual(hits.color_code.map((r) => r.code).sort(), ['TC-1111111', 'TC-2222222']);
    assert.deepEqual(hits.customer.map((r) => r.code).sort(), ['CUST-T1111111', 'CUST-T2222222']);
    assert.equal(hits.finished_sheet.length, 2);
    assert.equal(hits.color_code.length, 2); // 真实 2 条不命中
  });

  test('识别规则覆盖：TC-* 色号、CUST-T* 客户、冒烟* 标题', () => {
    const hits = findTestRows({ dbPath });
    const all = Object.values(hits).flat().map((r) => JSON.stringify(r));
    assert.ok(all.some((s) => s.includes('TC-')));
    assert.ok(all.some((s) => s.includes('CUST-T')));
    assert.ok(all.some((s) => s.includes('冒烟细码单')));
    assert.ok(!all.some((s) => s.includes('真实') || s.includes('家木森') || s.includes('REAL-A')));
  });
});

describe('cleanTestData', () => {
  test('dryRun 只报告不删除', () => {
    const res = cleanTestData({ dbPath, dryRun: true });
    assert.equal(res.deleted, 12);
    assert.equal(rows('color_code').length, 4);
  });

  test('删除测试行，保留真实行', () => {
    const res = cleanTestData({ dbPath });
    assert.equal(res.deleted, 12);
    assert.deepEqual(rows('color_code').map((r) => r.code), ['XL-901', 'XL-902']);
    assert.deepEqual(rows('customer').map((r) => r.code), ['REAL-A', 'JMS']);
    assert.deepEqual(rows('finished_sheet').map((r) => r.title), ['真实细码单']);
  });

  test('外键子行一并清理（子先行，不触发 FK 约束失败）', () => {
    const res = cleanTestData({ dbPath });
    // 垃圾子行：customer_color 引用垃圾客户/垃圾色（2 条）+ 垃圾单的栏段（2 条）
    // + 垃圾工单（dyeing 1 条、brushing 1 条，brushing←dyeing 需先删 brushing）
    assert.equal(res.deleted, 12);
    // 真实子行保留
    assert.equal(rows('customer_color').length, 2);
    assert.equal(rows('finished_sheet_section').length, 1);
    assert.deepEqual(rows('brushing_order').map((r) => r.supplier), ['顺发摇绒']);
    assert.deepEqual(rows('dyeing_order').map((r) => r.supplier), ['恒彩印染']);
  });

  test('没有垃圾时返回 0', () => {
    cleanTestData({ dbPath });
    const res = cleanTestData({ dbPath });
    assert.equal(res.deleted, 0);
  });
});
