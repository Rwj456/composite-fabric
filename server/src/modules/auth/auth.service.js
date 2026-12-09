/**
 * 认证服务层。
 * - 访问令牌：短时效 JWT，前端内存持有
 * - 刷新令牌：随机 JWT，哈希后存库（refresh_token），支持吊销与轮换
 */
import bcrypt from 'bcryptjs';
import jwt from 'jsonwebtoken';
import { getDb } from '../../db/index.js';
import config from '../../config/index.js';
import { UnauthorizedError, ErrorCode } from '../../utils/errors.js';
import logger from '../../utils/logger.js';
import {
  signAccessToken, signRefreshToken, hashToken,
} from '../../middlewares/auth.js';

function toUserDto(row) {
  return {
    id: Number(row.id),
    username: row.username,
    displayName: row.display_name,
    role: row.role,
    status: Number(row.status),
  };
}

/** 刷新令牌过期时间（转换为 MySQL DATETIME 兼容格式：YYYY-MM-DD HH:MM:SS，去掉 T 和 Z） */
function refreshExpiry() {
  const ttl = config.auth.refreshTtl;
  const m = /^(\d+)([smhd])$/.exec(ttl);
  const now = Date.now();
  const fmt = (d) => d.toISOString().slice(0, 19).replace('T', ' ');
  if (!m) return fmt(new Date(now + 7 * 24 * 3600 * 1000));
  const n = Number(m[1]);
  const unit = { s: 1000, m: 60_000, h: 3_600_000, d: 86_400_000 }[m[2]];
  return fmt(new Date(now + n * unit));
}

export const authService = {
  async login(username, password) {
    const db = getDb();
    const user = await db.queryOne('SELECT * FROM app_user WHERE username = ?', [username]);
    // 统一错误文案，避免暴露「用户是否存在」
    if (!user || Number(user.status) !== 1) {
      logger.warn('login failed: user not found or disabled', { username });
      throw new UnauthorizedError('用户名或密码错误');
    }
    // 异步 bcrypt：避免同步哈希计算阻塞事件循环（登录高峰时卡住全部请求）
    const okPwd = await bcrypt.compare(password, user.password_hash);
    if (!okPwd) {
      logger.warn('login failed: bad password', { username });
      throw new UnauthorizedError('用户名或密码错误');
    }

    const accessToken = signAccessToken(user);
    const { token: refreshToken, jti } = signRefreshToken(user);
    await db.execute(
      'INSERT INTO refresh_token (user_id, token_hash, expires_at, revoked) VALUES (?,?,?,0)',
      [user.id, hashToken(refreshToken), refreshExpiry()]
    );
    logger.info('login success', { userId: Number(user.id), username, jti });
    return {
      accessToken,
      refreshToken,
      expiresIn: config.auth.accessTtl,
      user: toUserDto(user),
    };
  },

  /** 刷新：校验令牌 + 查库未吊销 → 轮换（旧令牌吊销，发新令牌） */
  async refresh(refreshToken) {
    if (!refreshToken) throw new UnauthorizedError('缺少刷新令牌');
    let payload;
    try {
      payload = jwt.verify(refreshToken, config.auth.refreshSecret);
    } catch (err) {
      if (err.name === 'TokenExpiredError') throw new UnauthorizedError('登录已过期，请重新登录', ErrorCode.TOKEN_EXPIRED);
      throw new UnauthorizedError('刷新令牌无效');
    }
    if (payload.type !== 'refresh') throw new UnauthorizedError('刷新令牌类型不正确');

    const db = getDb();
    const hash = hashToken(refreshToken);
    const record = await db.queryOne('SELECT * FROM refresh_token WHERE token_hash = ?', [hash]);
    if (!record || Number(record.revoked) === 1) {
      logger.warn('refresh rejected: token revoked or unknown', { jti: payload.jti });
      throw new UnauthorizedError('刷新令牌已失效，请重新登录', ErrorCode.TOKEN_EXPIRED);
    }
    const user = await db.queryOne('SELECT * FROM app_user WHERE id = ?', [payload.sub]);
    if (!user || Number(user.status) !== 1) throw new UnauthorizedError('账号不可用');

    // 轮换：原子吊销旧令牌（条件 UPDATE 防并发重放——
    // 两个并发 refresh 同时读到 revoked=0 时，至多一个能拿到 affectedRows=1）
    const revokeResult = await db.execute(
      'UPDATE refresh_token SET revoked = 1 WHERE id = ? AND revoked = 0',
      [record.id]
    );
    if (revokeResult.affectedRows === 0) {
      // 令牌已被并发请求吊销（重放攻击或竞态），拒绝本次刷新
      logger.warn('refresh rejected: token revoked concurrently', { jti: payload.jti });
      throw new UnauthorizedError('刷新令牌已失效，请重新登录', ErrorCode.TOKEN_EXPIRED);
    }
    const accessToken = signAccessToken(user);
    const { token: newRefresh } = signRefreshToken(user);
    await db.execute(
      'INSERT INTO refresh_token (user_id, token_hash, expires_at, revoked) VALUES (?,?,?,0)',
      [user.id, hashToken(newRefresh), refreshExpiry()]
    );
    return { accessToken, refreshToken: newRefresh, expiresIn: config.auth.accessTtl, user: toUserDto(user) };
  },

  /** 登出：吊销该刷新令牌 */
  async logout(refreshToken) {
    if (!refreshToken) return true;
    const db = getDb();
    await db.execute('UPDATE refresh_token SET revoked = 1 WHERE token_hash = ?', [hashToken(refreshToken)]);
    return true;
  },

  async me(userId) {
    const db = getDb();
    const user = await db.queryOne('SELECT * FROM app_user WHERE id = ?', [userId]);
    if (!user) throw new UnauthorizedError('用户不存在');
    return toUserDto(user);
  },
};

export default authService;
