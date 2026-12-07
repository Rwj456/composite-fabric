/**
 * 认证与授权中间件。
 * - Access Token（短时效）走 Authorization: Bearer，绝不从 URL 取
 * - 刷新令牌走 httpOnly Cookie / 请求体，服务端存储（refresh_token 表）可吊销
 * - RBAC：admin / operator / viewer
 */
import crypto from 'node:crypto';
import jwt from 'jsonwebtoken';
import config from '../config/index.js';
import { getDb } from '../db/index.js';
import { UnauthorizedError, ForbiddenError, ErrorCode } from '../utils/errors.js';
import logger from '../utils/logger.js';

export const Role = Object.freeze({ ADMIN: 'admin', OPERATOR: 'operator', VIEWER: 'viewer' });

const ROLE_WEIGHT = { viewer: 1, operator: 2, admin: 3 };

export function signAccessToken(user) {
  return jwt.sign(
    { sub: String(user.id), username: user.username, role: user.role, type: 'access' },
    config.auth.accessSecret,
    { expiresIn: config.auth.accessTtl }
  );
}

export function signRefreshToken(user) {
  const jti = crypto.randomUUID();
  const token = jwt.sign(
    { sub: String(user.id), jti, type: 'refresh' },
    config.auth.refreshSecret,
    { expiresIn: config.auth.refreshTtl }
  );
  return { token, jti };
}

export function hashToken(token) {
  return crypto.createHash('sha256').update(token).digest('hex');
}

/** 解析并校验 Access Token */
export function authenticate(req, res, next) {
  const header = req.get('authorization') || '';
  const [scheme, token] = header.split(' ');
  if (scheme !== 'Bearer' || !token) {
    return next(new UnauthorizedError('缺少访问令牌'));
  }
  try {
    const payload = jwt.verify(token, config.auth.accessSecret);
    if (payload.type !== 'access') return next(new UnauthorizedError('令牌类型不正确'));
    req.user = { id: Number(payload.sub), username: payload.username, role: payload.role };
    next();
  } catch (err) {
    if (err.name === 'TokenExpiredError') {
      return next(new UnauthorizedError('访问令牌已过期', ErrorCode.TOKEN_EXPIRED));
    }
    logger.warn('invalid access token', { message: err.message });
    return next(new UnauthorizedError('访问令牌无效'));
  }
}

/** RBAC：要求至少具备某个角色权重 */
export function requireRole(minRole) {
  return (req, res, next) => {
    if (!req.user) return next(new UnauthorizedError());
    const need = ROLE_WEIGHT[minRole] ?? 99;
    const have = ROLE_WEIGHT[req.user.role] ?? 0;
    if (have < need) return next(new ForbiddenError(`需要 ${minRole} 及以上权限`));
    next();
  };
}

/** 可选认证：有令牌则解析，无则放行（用于健康检查等） */
export function optionalAuth(req, res, next) {
  const header = req.get('authorization') || '';
  if (!header.startsWith('Bearer ')) return next();
  return authenticate(req, res, next);
}

export default { authenticate, requireRole, optionalAuth, Role };
