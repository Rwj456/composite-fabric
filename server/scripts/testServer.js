/**
 * 独立测试服务器启动器（冒烟测试 / 前端集成验证共用）。
 *
 * 目的：测试不再连真实库——spawn 一个使用独立 SQLITE_FILE 与独立 PORT 的
 * 服务器子进程，测完关闭并删除测试库三文件。
 *
 * 用法：
 *   const srv = await startTestServer({ port: 3100, dbFile: './data/composite_fabric_smoke.db' });
 *   // ... fetch(`${srv.apiBase}/auth/login`) ...
 *   await srv.stop();
 */
import { spawn, spawnSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const SERVER_ROOT = path.join(__dirname, '..');

function dbFiles(dbFile) {
  const abs = path.resolve(SERVER_ROOT, dbFile);
  return [abs, `${abs}-wal`, `${abs}-shm`];
}

function removeDb(dbFile) {
  for (const f of dbFiles(dbFile)) {
    try { fs.rmSync(f, { force: true }); } catch { /* 忽略 */ }
  }
}

/** 建表 + 可选种子（针对测试库；migrate --reset --yes 过安全闸） */
function bootstrap(dbFile, withSeed) {
  const env = { ...process.env, SQLITE_FILE: dbFile, SQLITE_DRIVER: process.env.SQLITE_DRIVER || 'node' };
  const steps = [[process.execPath, ['src/db/migrate.js', '--reset', '--yes']]];
  if (withSeed) steps.push([process.execPath, ['src/db/seed.js']]);
  for (const [cmd, args] of steps) {
    const r = spawnSync(cmd, args, { cwd: SERVER_ROOT, env, encoding: 'utf8' });
    if (r.status !== 0) {
      throw new Error(`测试库初始化失败（${args.join(' ')}）：${r.stderr || r.stdout}`);
    }
  }
}

/**
 * 启动隔离测试服务器。
 * @param {{port?: number, dbFile?: string, withSeed?: boolean, timeoutMs?: number}} opts
 * @returns {Promise<{baseUrl: string, apiBase: string, pid: number, stop: () => Promise<void>}>}
 */
export async function startTestServer({
  port = 3100,
  dbFile = './data/composite_fabric_smoke.db',
  withSeed = true,
  timeoutMs = 20000,
} = {}) {
  removeDb(dbFile);
  bootstrap(dbFile, withSeed);

  const env = { ...process.env, SQLITE_FILE: dbFile, PORT: String(port), SQLITE_DRIVER: process.env.SQLITE_DRIVER || 'node' };
  const child = spawn(process.execPath, ['src/index.js'], { cwd: SERVER_ROOT, env, stdio: 'ignore' });

  const baseUrl = `http://localhost:${port}`;
  const deadline = Date.now() + timeoutMs;
  for (;;) {
    if (Date.now() > deadline) {
      child.kill();
      removeDb(dbFile);
      throw new Error(`测试服务器启动超时（${baseUrl}）`);
    }
    try {
      const res = await fetch(`${baseUrl}/health`);
      if (res.ok) break;
    } catch { /* 未就绪 */ }
    await new Promise((r) => setTimeout(r, 250));
  }

  return {
    baseUrl,
    apiBase: `${baseUrl}/api`,
    pid: child.pid,
    async stop() {
      child.kill();
      await new Promise((r) => setTimeout(r, 300));
      removeDb(dbFile);
    },
  };
}
