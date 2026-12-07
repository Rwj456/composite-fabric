/**
 * 数据库一键备份 + 保留策略。
 *
 * 用法： npm run backup [-- [keepN]]
 * 也可被 reset 安全闸 import： createBackup() 失败则拒绝 reset。
 *
 * 备份方式：冷复制 .db/-wal/-shm 三文件到 backups/<时间戳>/，
 * 再对副本执行 wal_checkpoint(TRUNCATE) 压实（只动副本，不动源库），
 * 最后只读打开副本校验表行数与源一致。
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { DatabaseSync } from 'node:sqlite';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const DATA_DIR = path.join(__dirname, '..', 'data');
const BACKUP_ROOT = path.join(__dirname, '..', 'backups');

function ts() {
  const d = new Date();
  const p = (n) => String(n).padStart(2, '0');
  return `${d.getFullYear()}${p(d.getMonth() + 1)}${p(d.getDate())}-${p(d.getHours())}${p(d.getMinutes())}${p(d.getSeconds())}`;
}

/**
 * 保留策略：备份目录按名称（时间戳）排序，保留最近 keepN 份，删除更旧的。
 * @returns {string[]} 被删除的目录名
 */
export function prune({ backupRoot = BACKUP_ROOT, keepN = 30 } = {}) {
  if (!fs.existsSync(backupRoot)) return [];
  const dirs = fs.readdirSync(backupRoot)
    .filter((n) => fs.statSync(path.join(backupRoot, n)).isDirectory())
    .sort(); // 时间戳目录名字典序 = 时间序
  const excess = dirs.length - keepN;
  if (excess <= 0) return [];
  const deleted = dirs.slice(0, excess);
  for (const name of deleted) fs.rmSync(path.join(backupRoot, name), { recursive: true, force: true });
  return deleted;
}

/** 源库与副本的行数快照（每张用户表） */
function tableCounts(file) {
  const db = new DatabaseSync(file, { readOnly: true });
  const tables = db.prepare(
    "SELECT name FROM sqlite_master WHERE type='table' AND name NOT LIKE 'sqlite_%'",
  ).all();
  const counts = {};
  for (const t of tables) counts[t.name] = db.prepare(`SELECT COUNT(*) n FROM "${t.name}"`).get().n;
  db.close();
  return counts;
}

/**
 * 创建一次备份。
 * @param {{dbPath?: string, backupRoot?: string, keepN?: number}} opts
 * @returns {Promise<{dir: string, files: string[]}>}
 */
export async function createBackup({ dbPath = path.join(DATA_DIR, 'composite_fabric.db'), backupRoot = BACKUP_ROOT, keepN = 30 } = {}) {
  if (!fs.existsSync(dbPath)) throw new Error(`源库不存在：${dbPath}`);
  const base = path.basename(dbPath);
  const dir = path.join(backupRoot, ts());
  fs.mkdirSync(dir, { recursive: true });

  // 冷复制三文件（存在的都复制）
  const files = [];
  for (const suf of ['', '-wal', '-shm']) {
    const src = dbPath + suf;
    if (fs.existsSync(src)) {
      fs.copyFileSync(src, path.join(dir, base + suf));
      files.push(base + suf);
    }
  }

  // 副本 checkpoint 压实（只动副本；失败不阻塞，副本仍可用）
  const copyPath = path.join(dir, base);
  try {
    const db = new DatabaseSync(copyPath);
    db.exec('PRAGMA wal_checkpoint(TRUNCATE)');
    db.close();
  } catch { /* 无 WAL 或 checkpoint 不适用时忽略 */ }

  // 副本校验：表行数与源一致
  const src = tableCounts(dbPath);
  const dst = tableCounts(copyPath);
  for (const [t, n] of Object.entries(src)) {
    if (dst[t] !== n) throw new Error(`备份校验失败：${t} 行数不一致（源 ${n} vs 备份 ${dst[t]}）`);
  }

  if (keepN > 0) prune({ backupRoot, keepN });
  return { dir, files };
}

/* CLI 入口 */
const isMain = process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url);
if (isMain) {
  const keepArg = process.argv.find((a) => /^\d+$/.test(a));
  const keepN = keepArg ? Number(keepArg) : Number(process.env.KEEP_N || 30);
  try {
    const res = await createBackup({ keepN });
    console.log(`✅ 备份完成：${res.dir}`);
    console.log(`   文件：${res.files.join(', ')}`);
    console.log(`   保留策略：最近 ${keepN} 份`);
  } catch (e) {
    console.error(`❌ 备份失败：${e.message}`);
    process.exit(1);
  }
}
