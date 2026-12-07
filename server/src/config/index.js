/**
 * 集中配置：所有配置来自环境变量，启动时集中校验，快速失败。
 * 业务代码只从本模块读取配置，禁止直接访问 process.env。
 */
import 'dotenv/config';
import { z } from 'zod';

const schema = z
  .object({
    NODE_ENV: z.enum(['development', 'production', 'test']).default('development'),
    PORT: z.coerce.number().int().positive().default(3000),

    DB_CLIENT: z.enum(['sqlite', 'mysql']).default('sqlite'),
    SQLITE_FILE: z.string().default('./data/composite_fabric.db'),
    // SQLite 驱动：better-sqlite3（默认，需原生二进制）/ node（Node ≥22.5 内置，零编译）
    SQLITE_DRIVER: z.enum(['better-sqlite3', 'node']).default('better-sqlite3'),
    DB_HOST: z.string().default('127.0.0.1'),
    DB_PORT: z.coerce.number().int().positive().default(3306),
    DB_USER: z.string().default('root'),
    DB_PASSWORD: z.string().default(''),
    DB_NAME: z.string().default('composite_fabric'),
    DB_POOL_MIN: z.coerce.number().int().nonnegative().default(2),
    DB_POOL_MAX: z.coerce.number().int().positive().default(10),

    JWT_ACCESS_SECRET: z.string().min(16, 'JWT_ACCESS_SECRET 至少 16 位'),
    JWT_REFRESH_SECRET: z.string().min(16, 'JWT_REFRESH_SECRET 至少 16 位'),
    JWT_ACCESS_TTL: z.string().default('15m'),
    JWT_REFRESH_TTL: z.string().default('7d'),

    CORS_ORIGINS: z.string().default('http://localhost:5173'),

    LOSS_RATE_GOOD: z.coerce.number().default(0.05),
    LOSS_RATE_WARN: z.coerce.number().default(0.1),
  })
  .superRefine((val, ctx) => {
    if (val.NODE_ENV === 'production') {
      if (val.JWT_ACCESS_SECRET.includes('change_me')) {
        ctx.addIssue({ code: 'custom', path: ['JWT_ACCESS_SECRET'], message: '生产环境禁止使用默认密钥' });
      }
      if (val.CORS_ORIGINS.split(',').map((s) => s.trim()).includes('*')) {
        ctx.addIssue({ code: 'custom', path: ['CORS_ORIGINS'], message: '生产环境禁止使用通配符 CORS 来源' });
      }
      if (val.DB_CLIENT === 'sqlite') {
        ctx.addIssue({ code: 'custom', path: ['DB_CLIENT'], message: '生产环境不建议使用 SQLite' });
      }
    }
    if (val.DB_POOL_MIN > val.DB_POOL_MAX) {
      ctx.addIssue({ code: 'custom', path: ['DB_POOL_MIN'], message: 'DB_POOL_MIN 不能大于 DB_POOL_MAX' });
    }
    if (val.LOSS_RATE_GOOD > val.LOSS_RATE_WARN) {
      ctx.addIssue({ code: 'custom', path: ['LOSS_RATE_GOOD'], message: 'LOSS_RATE_GOOD 不能大于 LOSS_RATE_WARN' });
    }
  });

function loadConfig() {
  const parsed = schema.safeParse(process.env);
  if (!parsed.success) {
    const issues = parsed.error.issues
      .map((i) => `  · ${i.path.join('.')}: ${i.message}`)
      .join('\n');
    // 启动期失败：直接 stderr 输出后退出，避免带着错误配置运行
    console.error(`\n[config] 环境变量校验失败，服务无法启动：\n${issues}\n`);
    console.error('请参考 .env.example 补全配置。\n');
    process.exit(1);
  }

  const env = parsed.data;
  const isProd = env.NODE_ENV === 'production';

  return Object.freeze({
    env: env.NODE_ENV,
    isProd,
    isTest: env.NODE_ENV === 'test',
    port: env.PORT,
    db: Object.freeze({
      client: env.DB_CLIENT,
      sqliteFile: env.SQLITE_FILE,
      sqliteDriver: env.SQLITE_DRIVER,
      host: env.DB_HOST,
      port: env.DB_PORT,
      user: env.DB_USER,
      password: env.DB_PASSWORD,
      database: env.DB_NAME,
      poolMin: env.DB_POOL_MIN,
      poolMax: env.DB_POOL_MAX,
    }),
    auth: Object.freeze({
      accessSecret: env.JWT_ACCESS_SECRET,
      refreshSecret: env.JWT_REFRESH_SECRET,
      accessTtl: env.JWT_ACCESS_TTL,
      refreshTtl: env.JWT_REFRESH_TTL,
    }),
    corsOrigins: env.CORS_ORIGINS.split(',').map((s) => s.trim()).filter(Boolean),
    loss: Object.freeze({ good: env.LOSS_RATE_GOOD, warn: env.LOSS_RATE_WARN }),
  });
}

export const config = loadConfig();
export default config;
