/**
 * 全局错误处理中间件。
 * - 统一转成 { code, message, data:null } 结构
 * - 5xx 不返回堆栈与内部细节，仅记录日志
 * - 已知数据库唯一键冲突转成业务错误码
 */
import { ZodError } from 'zod';
import { AppError, ErrorCode } from '../utils/errors.js';
import logger from '../utils/logger.js';

export function notFoundHandler(req, res) {
  res.status(404).json({ code: ErrorCode.NOT_FOUND, message: `接口不存在: ${req.method} ${req.path}`, data: null });
}

// eslint-disable-next-line no-unused-vars
export function errorHandler(err, req, res, next) {
  const log = req.log || logger;

  // Zod 校验错误 → 400，暴露字段级信息
  if (err instanceof ZodError) {
    const details = err.issues.map((i) => ({ field: i.path.join('.') || '(root)', message: i.message }));
    log.warn('validation failed', { details });
    return res.status(400).json({ code: ErrorCode.VALIDATION, message: '参数校验失败', data: null, details });
  }

  // 已知业务异常
  if (err instanceof AppError) {
    const level = err.status >= 500 ? 'error' : 'warn';
    log[level]('app error', { code: err.code, status: err.status, message: err.message });
    return res.status(err.status).json({
      code: err.code,
      message: err.expose ? err.message : '服务端内部错误',
      data: null,
      ...(err.details ? { details: err.details } : {}),
    });
  }

  // 数据库唯一键冲突
  const dbCode = err?.code;
  if (dbCode === 'SQLITE_CONSTRAINT_UNIQUE' || dbCode === 'ER_DUP_ENTRY') {
    log.warn('duplicate key', { message: err.message });
    return res.status(400).json({ code: ErrorCode.DUPLICATE_KEY, message: '数据已存在（唯一键冲突）', data: null });
  }
  if (dbCode === 'SQLITE_CONSTRAINT_FOREIGNKEY' || dbCode === 'ER_NO_REFERENCED_ROW_2') {
    log.warn('foreign key violation', { message: err.message });
    return res.status(400).json({ code: ErrorCode.VALIDATION, message: '关联数据不存在或已被引用', data: null });
  }

  // 未知异常：记录完整堆栈，对外只给通用提示
  log.error('unhandled error', { message: err?.message, stack: err?.stack });
  return res.status(500).json({ code: ErrorCode.INTERNAL, message: '服务端内部错误，请稍后重试', data: null });
}

export default errorHandler;
