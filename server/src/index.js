/**
 * 服务入口：启动 HTTP 服务 + 就绪探测 + 优雅停机。
 * 配置在 config 模块集中校验，校验失败直接退出（快速失败）。
 */
import { createApp } from './app.js';
import config from './config/index.js';
import logger from './utils/logger.js';
import { getDb, closeDb } from './db/index.js';

const app = createApp();

// 启动前探测数据库
try {
  await getDb().ping();
} catch (err) {
  logger.error('数据库连接失败，服务无法启动', { client: config.db.client, error: err.message });
  process.exit(1);
}

const server = app.listen(config.port, () => {
  logger.info('server started', {
    port: config.port,
    env: config.env,
    db: config.db.client,
    corsOrigins: config.corsOrigins,
  });
});

/** 优雅停机：停止接收新连接 → 关闭数据库 → 退出 */
let shuttingDown = false;
async function shutdown(signal) {
  if (shuttingDown) return;
  shuttingDown = true;
  logger.warn('shutdown signal received', { signal });

  const forceTimer = setTimeout(() => {
    logger.error('shutdown timeout, force exit');
    process.exit(1);
  }, 10_000);
  forceTimer.unref();

  server.close(async () => {
    try {
      await closeDb();
      logger.info('shutdown complete');
      process.exit(0);
    } catch (err) {
      logger.error('shutdown error', { error: err.message });
      process.exit(1);
    }
  });
}

process.on('SIGTERM', () => shutdown('SIGTERM'));
process.on('SIGINT', () => shutdown('SIGINT'));

process.on('unhandledRejection', (reason) => {
  logger.error('unhandledRejection', { reason: reason instanceof Error ? reason.message : String(reason), stack: reason?.stack });
});
process.on('uncaughtException', (err) => {
  logger.error('uncaughtException', { error: err.message, stack: err.stack });
  shutdown('uncaughtException');
});

export default server;
