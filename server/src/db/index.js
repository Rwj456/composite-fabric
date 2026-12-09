/**
 * 数据库访问层（适配器模式）
 * - 开发/演示：SQLite
 *     · 默认驱动 better-sqlite3（需编译/预编译二进制）
 *     · 可选驱动 node:sqlite（Node ≥22.5 内置，零编译）
 *   —— 通过环境变量 DB_SQLITE_DRIVER=better-sqlite3|node(:sqlite) 切换
 * - 生产：MySQL（mysql2/promise，连接池）
 *
 * 对上暴露统一接口：query / queryOne / execute / transaction / ping / close。
 * 仓储层只依赖该接口，不感知具体驱动；切换数据库只改 DB_CLIENT 环境变量。
 */
import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';
import config from '../config/index.js';
import logger from '../utils/logger.js';

// ESM 环境下加载 CJS 原生模块
const require = createRequire(import.meta.url);

const numFields = (rows) => rows;

/** SQLite 适配器（better-sqlite3） */
class SqliteAdapter {
  constructor(file) {
    const abs = path.resolve(process.cwd(), file);
    fs.mkdirSync(path.dirname(abs), { recursive: true });
    const Database = require('better-sqlite3');
    this.db = new Database(abs);
    this.db.pragma('journal_mode = WAL');
    this.db.pragma('foreign_keys = ON');
    this.client = 'sqlite';
    this.driver = 'better-sqlite3';
    logger.info('database connected', { client: 'sqlite', driver: this.driver, file: abs });
  }

  async query(sql, params = []) {
    return this.db.prepare(sql).all(...params);
  }

  async queryOne(sql, params = []) {
    return this.db.prepare(sql).get(...params) ?? null;
  }

  async execute(sql, params = []) {
    const info = this.db.prepare(sql).run(...params);
    return { affectedRows: info.changes, insertId: Number(info.lastInsertRowid) };
  }

  /** 事务：fn 内全部成功才提交，任一异常回滚（手动 BEGIN/COMMIT，支持 async fn） */
  async transaction(fn) {
    const runner = {
      query: async (sql, p = []) => this.db.prepare(sql).all(...p),
      queryOne: async (sql, p = []) => this.db.prepare(sql).get(...p) ?? null,
      execute: async (sql, p = []) => {
        const info = this.db.prepare(sql).run(...p);
        return { affectedRows: info.changes, insertId: Number(info.lastInsertRowid) };
      },
    };
    // BEGIN IMMEDIATE：立即获取 RESERVED 锁，避免 DEFERRED 事务下
    // 两个并发事务同时通过校验再写入导致超卖（如分配匹数超批次剩余）
    this.db.exec('BEGIN IMMEDIATE');
    try {
      const result = await fn(runner);
      this.db.exec('COMMIT');
      return result;
    } catch (err) {
      try {
        this.db.exec('ROLLBACK');
      } catch (rollbackErr) {
        logger.error('sqlite rollback failed', { error: rollbackErr.message });
      }
      throw err;
    }
  }

  async ping() {
    this.db.prepare('SELECT 1').get();
    return true;
  }

  async close() {
    this.db.close();
  }
}

/**
 * SQLite 适配器（node:sqlite，Node ≥22.5 内置）。
 * 用于无法编译原生模块的环境（如缺 C++ 工具链的 Windows）——零依赖、零编译。
 * API 与 better-sqlite3 高度一致，仅类名与 pragma 写法略有差异。
 */
class NodeSqliteAdapter {
  constructor(file) {
    const abs = path.resolve(process.cwd(), file);
    fs.mkdirSync(path.dirname(abs), { recursive: true });
    const { DatabaseSync } = require('node:sqlite');
    this.db = new DatabaseSync(abs);
    this.db.exec('PRAGMA journal_mode = WAL');
    this.db.exec('PRAGMA foreign_keys = ON');
    this.client = 'sqlite';
    this.driver = 'node:sqlite';
    logger.info('database connected', { client: 'sqlite', driver: this.driver, file: abs });
  }

  async query(sql, params = []) {
    return this.db.prepare(sql).all(...params);
  }

  async queryOne(sql, params = []) {
    return this.db.prepare(sql).get(...params) ?? null;
  }

  async execute(sql, params = []) {
    const info = this.db.prepare(sql).run(...params);
    return { affectedRows: Number(info.changes), insertId: Number(info.lastInsertRowid) };
  }

  async transaction(fn) {
    const runner = {
      query: async (sql, p = []) => this.db.prepare(sql).all(...p),
      queryOne: async (sql, p = []) => this.db.prepare(sql).get(...p) ?? null,
      execute: async (sql, p = []) => {
        const info = this.db.prepare(sql).run(...p);
        return { affectedRows: Number(info.changes), insertId: Number(info.lastInsertRowid) };
      },
    };
    // BEGIN IMMEDIATE：立即获取 RESERVED 锁，避免 DEFERRED 事务下
    // 两个并发事务同时通过校验再写入导致超卖（如分配匹数超批次剩余）
    this.db.exec('BEGIN IMMEDIATE');
    try {
      const result = await fn(runner);
      this.db.exec('COMMIT');
      return result;
    } catch (err) {
      try {
        this.db.exec('ROLLBACK');
      } catch (rollbackErr) {
        logger.error('sqlite rollback failed', { error: rollbackErr.message });
      }
      throw err;
    }
  }

  async ping() {
    this.db.prepare('SELECT 1').get();
    return true;
  }

  async close() {
    this.db.close();
  }
}


/** MySQL 适配器 */
class MysqlAdapter {
  constructor(cfg) {
    const mysql = require('mysql2/promise');
    this.pool = mysql.createPool({
      host: cfg.host,
      port: cfg.port,
      user: cfg.user,
      password: cfg.password,
      database: cfg.database,
      waitForConnections: true,
      connectionLimit: cfg.poolMax,
      queueLimit: 0,
      decimalNumbers: true, // DECIMAL 直接返回 number
      namedPlaceholders: false,
    });
    this.client = 'mysql';
    logger.info('database connected', { client: 'mysql', host: cfg.host, database: cfg.database });
  }

  async query(sql, params = []) {
    const [rows] = await this.pool.execute(sql, params);
    return rows;
  }

  async queryOne(sql, params = []) {
    const rows = await this.query(sql, params);
    return rows[0] ?? null;
  }

  async execute(sql, params = []) {
    const [result] = await this.pool.execute(sql, params);
    return { affectedRows: result.affectedRows, insertId: result.insertId };
  }

  async transaction(fn) {
    const conn = await this.pool.getConnection();
    try {
      await conn.beginTransaction();
      const runner = {
        query: async (sql, p = []) => {
          const [rows] = await conn.execute(sql, p);
          return rows;
        },
        queryOne: async (sql, p = []) => {
          const [rows] = await conn.execute(sql, p);
          return rows[0] ?? null;
        },
        execute: async (sql, p = []) => {
          const [r] = await conn.execute(sql, p);
          return { affectedRows: r.affectedRows, insertId: r.insertId };
        },
      };
      const result = await fn(runner);
      await conn.commit();
      return result;
    } catch (err) {
      await conn.rollback();
      throw err;
    } finally {
      conn.release();
    }
  }

  async ping() {
    await this.pool.query('SELECT 1');
    return true;
  }

  async close() {
    await this.pool.end();
  }
}

let adapter = null;

export function getDb() {
  if (!adapter) {
    if (config.db.client === 'mysql') {
      adapter = new MysqlAdapter(config.db);
    } else {
      // 驱动选择：better-sqlite3（默认，兼容性最好）/ node:sqlite（零编译，需 Node ≥22.5）
      const useNodeSqlite = ['node', 'node:sqlite', 'nodesqlite'].includes(
        String(config.db.sqliteDriver || '').toLowerCase(),
      );
      adapter = useNodeSqlite
        ? new NodeSqliteAdapter(config.db.sqliteFile)
        : new SqliteAdapter(config.db.sqliteFile);
    }
  }
  return adapter;
}

export async function closeDb() {
  if (adapter) {
    await adapter.close();
    adapter = null;
  }
}

export { numFields };
export default getDb;
