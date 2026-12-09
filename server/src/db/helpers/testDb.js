/**
 * 集成测试辅助：在临时 SQLite 库上执行全部迁移，返回隔离的 db 句柄。
 *
 * 用法（测试文件顶部）：
 *   import { setupTestDb } from './helpers/testDb.js';
 *   const { db, close } = await setupTestDb();
 *   // ... 测试 ...
 *   await close();
 *
 * 原理：每个测试文件用唯一临时库文件，直接执行 migrations/*.sqlite.sql，
 * 不经过 migrate.js 的 CLI 入口（避免 --reset 安全闸与备份逻辑）。
 */
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
// helpers/ 在 src/db/ 下，向上三层到 server 根目录
const SERVER_ROOT = path.resolve(__dirname, '../../..');
const MIGRATIONS_DIR = path.join(SERVER_ROOT, 'src/db/migrations');

/** 按前缀去重，取 sqlite 方言文件 */
function listSqliteMigrations() {
  const seen = new Map();
  for (const f of fs.readdirSync(MIGRATIONS_DIR).sort()) {
    const m = f.match(/^(\d+)_.*\.sqlite\.sql$/);
    if (!m) continue;
    const id = m[1];
    if (!seen.has(id)) seen.set(id, path.join(MIGRATIONS_DIR, f));
  }
  return [...seen.values()];
}

/** 极简 SQL 拆分：按分号切分，忽略空语句（迁移文件无字符串内分号） */
function splitStatements(sql) {
  return sql
    .split(';')
    .map((s) => s.replace(/^\s*--.*$/gm, '').trim())
    .filter((s) => s.length > 0);
}

/**
 * 创建隔离测试库并执行全部迁移。
 * @returns {Promise<{db: import('../db/index.js').default, close: () => Promise<void>}>}
 */
export async function setupTestDb() {
  // 唯一临时库路径（避免并发测试文件互踩）
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'cf-test-'));
  const dbFile = path.join(tmpDir, 'test.db');

  // 通过环境变量让 config/db 层指向临时库
  process.env.SQLITE_FILE = dbFile;
  process.env.SQLITE_DRIVER = process.env.SQLITE_DRIVER || 'node';
  process.env.JWT_ACCESS_SECRET = process.env.JWT_ACCESS_SECRET || 'test_access_secret_32_chars_long!!';
  process.env.JWT_REFRESH_SECRET = process.env.JWT_REFRESH_SECRET || 'test_refresh_secret_32_chars_long!!';

  // 延迟导入：确保环境变量在 config 加载前已设置
  const { getDb, closeDb } = await import('../index.js');
  const db = getDb();

  for (const file of listSqliteMigrations()) {
    const sql = fs.readFileSync(file, 'utf8');
    for (const stmt of splitStatements(sql)) {
      await db.execute(stmt);
    }
  }

  return {
    db,
    async close() {
      await closeDb();
      try { fs.rmSync(tmpDir, { recursive: true, force: true }); } catch { /* ignore */ }
    },
  };
}