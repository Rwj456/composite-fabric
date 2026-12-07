/**
 * 请求上下文：为每个请求生成 requestId，挂载派生 logger，
 * 记录访问日志（含耗时/状态码）。请求链路全程可追踪。
 */
import { randomUUID } from 'node:crypto';
import logger from '../utils/logger.js';

export function requestContext(req, res, next) {
  const requestId = req.get('x-request-id') || randomUUID();
  req.requestId = requestId;
  req.log = logger.child({ requestId, method: req.method, path: req.originalUrl });
  res.setHeader('x-request-id', requestId);

  const start = process.hrtime.bigint();
  res.on('finish', () => {
    const ms = Number(process.hrtime.bigint() - start) / 1e6;
    const level = res.statusCode >= 500 ? 'error' : res.statusCode >= 400 ? 'warn' : 'info';
    req.log[level]('request', {
      status: res.statusCode,
      durationMs: Math.round(ms * 100) / 100,
      ip: req.ip,
    });
  });
  next();
}

export default requestContext;
