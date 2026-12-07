/**
 * 自动包装 Router：拦截所有 .get/.post/.put/.patch/.delete 的 handler，
 * 把 async 异常转给 next(err)。这样路由文件保持简洁，无需手写 try/catch。
 *
 * 用法： const router = safeRouter();
 */
import { Router } from 'express';
import { asyncHandler } from './asyncHandler.js';

const METHODS = ['get', 'post', 'put', 'patch', 'delete', 'all', 'use'];

export function safeRouter(options) {
  const router = Router(options);
  for (const method of METHODS) {
    const original = router[method].bind(router);
    router[method] = (...args) => {
      const wrapped = args.map((arg) => {
        // 只包装函数型 handler；Router 实例 / 字符串路径 / 中间件数组保持原样
        if (typeof arg === 'function' && arg.length <= 3) return asyncHandler(arg);
        if (Array.isArray(arg)) {
          return arg.map((a) => (typeof a === 'function' && a.length <= 3 ? asyncHandler(a) : a));
        }
        return arg;
      });
      return original(...wrapped);
    };
  }
  return router;
}

export default safeRouter;
