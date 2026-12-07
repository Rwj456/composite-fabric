/**
 * backup.js 单元测试（node:test）。
 * 运行： node --test scripts/backup.test.js
 */
import { test, describe, beforeEach, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { createBackup, prune } from './backup.js';

let tmp;
let dbPath;
let backupRoot;

/** 造一个源库：表 t1 有 n 行 */
function makeSourceDb(n = 3) {
  const db = new DatabaseSync(dbPath);
  db.exec('CREATE TABLE t1 (id INTEGER PRIMARY KEY, name TEXT)');
  for (let i = 1; i <= n; i++) db.exec(`INSERT INTO t1 (name) VALUES ('行${i}')`);
  db.close();
}

function countRows(file) {
  const db = new DatabaseSync(file, { readOnly: true });
  const r = db.prepare('SELECT COUNT(*) n FROM t1').get();
  db.close();
  return r.n;
}

beforeEach(() => {
  tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'bkptest-'));
  dbPath = path.join(tmp, 'data', 'test.db');
  backupRoot = path.join(tmp, 'backups');
  fs.mkdirSync(path.dirname(dbPath), { recursive: true });
  makeSourceDb(3);
});

afterEach(() => fs.rmSync(tmp, { recursive: true, force: true }));

describe('createBackup', () => {
  test('把 db/-wal/-shm 复制到时间戳目录并返回路径清单', async () => {
    const res = await createBackup({ dbPath, backupRoot });
    assert.ok(res.dir.startsWith(backupRoot), '备份目录在 backupRoot 下');
    assert.ok(fs.existsSync(res.dir));
    assert.ok(fs.existsSync(path.join(res.dir, 'test.db')));
    // 返回的 files 应包含实际复制的文件名
    assert.ok(res.files.includes('test.db'));
  });

  test('备份副本可打开且行数与源一致（副本校验）', async () => {
    const res = await createBackup({ dbPath, backupRoot });
    assert.equal(countRows(path.join(res.dir, 'test.db')), 3);
  });

  test('源库不存在时抛出错误', async () => {
    await assert.rejects(
      () => createBackup({ dbPath: path.join(tmp, 'nope.db'), backupRoot }),
      /源库不存在/,
    );
  });

  test('keepN 参数触发自动清理（保留最近 3 份）', async () => {
    for (let i = 0; i < 5; i++) {
      await createBackup({ dbPath, backupRoot, keepN: 3 });
      await new Promise((r) => setTimeout(r, 1100)); // 时间戳目录名精确到秒
    }
    const dirs = fs.readdirSync(backupRoot).sort();
    assert.equal(dirs.length, 3);
  });
});

describe('prune', () => {
  test('保留最近 keepN 份，删除更旧的，返回被删目录名', () => {
    fs.mkdirSync(backupRoot, { recursive: true });
    for (const name of ['20260101-000001', '20260102-000001', '20260103-000001', '20260104-000001']) {
      fs.mkdirSync(path.join(backupRoot, name));
    }
    const deleted = prune({ backupRoot, keepN: 2 });
    const remain = fs.readdirSync(backupRoot).sort();
    assert.deepEqual(remain, ['20260103-000001', '20260104-000001']);
    assert.deepEqual(deleted.sort(), ['20260101-000001', '20260102-000001']);
  });

  test('不超过 keepN 时不动', () => {
    fs.mkdirSync(backupRoot, { recursive: true });
    for (const name of ['20260101-000001', '20260102-000001']) {
      fs.mkdirSync(path.join(backupRoot, name));
    }
    const deleted = prune({ backupRoot, keepN: 5 });
    assert.deepEqual(deleted, []);
    assert.equal(fs.readdirSync(backupRoot).length, 2);
  });

  test('备份根目录不存在时返回空', () => {
    const deleted = prune({ backupRoot: path.join(tmp, 'no-such'), keepN: 3 });
    assert.deepEqual(deleted, []);
  });
});
