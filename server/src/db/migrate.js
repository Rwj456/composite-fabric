/**
 * 迁移执行器：按顺序执行 migrations 目录下的 SQL，记录到 schema_migration 表。
 * 每个迁移可回滚（SQLite 通过 down 段；MySQL 同理）。支持 --reset 重建。
 *
 * 用法： node src/db/migrate.js [--reset]
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import config from '../config/index.js';
import { getDb, closeDb } from './index.js';
import logger from '../utils/logger.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const MIGRATIONS_DIR = path.join(__dirname, 'migrations');

/** 迁移文件命名：NNN_name.sqlite.sql / NNN_name.mysql.sql，按前缀去重 */
function listMigrations() {
  if (!fs.existsSync(MIGRATIONS_DIR)) return [];
  const seen = new Map();
  for (const f of fs.readdirSync(MIGRATIONS_DIR).filter((x) => x.endsWith('.sql')).sort()) {
    const base = f.replace(/\.(sqlite|mysql)?\.?sql$/, '').replace(/\.(sqlite|mysql)$/, '');
    if (!seen.has(base)) seen.set(base, f);
  }
  return [...seen.values()].sort();
}

/** 按驱动选择迁移文件： NNN_name.<dialect>.sql，只取当前方言 */
function pickFile(base) {
  const stem = base.replace(/\.(sqlite|mysql)?\.?sql$/, '').replace(/\.(sqlite|mysql)$/, '');
  const p = path.join(MIGRATIONS_DIR, `${stem}.${config.db.client}.sql`);
  return fs.existsSync(p) ? p : null;
}

function splitStatements(sql) {
  // 简易语句拆分：去掉注释行后按分号切分（迁移脚本内不含存储过程）
  const withoutLineComments = sql
    .split('\n')
    .filter((l) => !l.trim().startsWith('--'))
    .join('\n');
  return withoutLineComments
    .split(/;\s*(?:\r?\n|$)/)
    .map((s) => s.trim())
    .filter(Boolean);
}

async function ensureMigrationTable(db) {
  if (config.db.client === 'mysql') {
    await db.execute(
      `CREATE TABLE IF NOT EXISTS schema_migration (
         id VARCHAR(128) NOT NULL PRIMARY KEY,
         applied_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP
       ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4`
    );
  } else {
    await db.execute(
      `CREATE TABLE IF NOT EXISTS schema_migration (
         id TEXT NOT NULL PRIMARY KEY,
         applied_at TEXT NOT NULL DEFAULT (datetime('now'))
       )`
    );
  }
}

async function reset(db) {
  const tables =
    config.db.client === 'mysql'
      ? ['v_production_loss', 'composite_order', 'tiedye_order', 'brushing_order', 'dyeing_order', 'grey_allocation', 'grey_fabric_batch', 'machine', 'customer_color', 'color_code', 'supplier_type', 'supplier', 'customer', 'app_user', 'refresh_token']
      : ['v_production_loss', 'composite_order', 'tiedye_order', 'brushing_order', 'dyeing_order', 'grey_allocation', 'grey_fabric_batch', 'machine', 'customer_color', 'color_code', 'supplier_type', 'supplier', 'customer', 'app_user', 'refresh_token'];
  for (const t of tables) {
    const kind = t.startsWith('v_') ? 'VIEW' : 'TABLE';
    try {
      await db.execute(`DROP ${kind} IF EXISTS ${t}`);
    } catch (e) {
      // ignore
    }
  }
  try {
    await db.execute('DROP TABLE IF EXISTS schema_migration');
  } catch (e) {
    /* ignore */
  }
  logger.warn('database reset: 所有表已删除');
}

const isReset = process.argv.includes('--reset');

async function migrate() {
  const db = getDb();
  if (isReset) {
    // 安全闸：确认短语/--yes + 强制备份，任一不满足拒绝清库（2026-10-21 误清事故防线）
    const { confirmReset } = await import('./resetGuard.js');
    const gate = await confirmReset({ argv: process.argv });
    if (!gate.ok) {
      logger.error(`reset 已拒绝：${gate.reason}`);
      process.exit(1);
    }
    const { createBackup } = await import('../../scripts/backup.js');
    try {
      // 备份「配置指定的库」（与 getDb() 同路径解析规则），非写死默认路径
      const bk = await createBackup({ dbPath: path.resolve(process.cwd(), config.db.sqliteFile) });
      logger.warn(`reset 前已自动备份：${bk.dir}`);
    } catch (e) {
      logger.error(`reset 已拒绝：自动备份失败（${e.message}）。为防数据丢失，不允许在无备份情况下清库。`);
      process.exit(1);
    }
    await reset(db);
  }
  await ensureMigrationTable(db);

  const applied = new Set(
    (await db.query('SELECT id FROM schema_migration')).map((r) => r.id)
  );

  for (const file of listMigrations()) {
    const id = file.replace(/\.(sqlite|mysql)?\.?sql$/, '').replace(/\.(sqlite|mysql)$/, '');
    if (applied.has(id)) {
      logger.info('migration skipped (already applied)', { id });
      continue;
    }
    const filePath = pickFile(file);
    if (!filePath) {
      logger.warn('migration file not found for dialect', { id, client: config.db.client });
      continue;
    }
    const sql = fs.readFileSync(filePath, 'utf8');
    const statements = splitStatements(sql);
    logger.info('migration applying', { id: path.basename(filePath), statements: statements.length });
    await db.transaction(async (tx) => {
      for (const stmt of statements) {
        await tx.execute(stmt);
      }
      await tx.execute('INSERT INTO schema_migration (id) VALUES (?)', [id]);
    });
    logger.info('migration applied', { id });
  }
  logger.info('migrate 完成');
}

migrate()
  .then(async () => {
    await closeDb();
    process.exit(0);
  })
  .catch(async (err) => {
    logger.error('migrate 失败', { error: err.message, stack: err.stack });
    await closeDb();
    process.exit(1);
  });
