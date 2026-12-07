/**
 * 输入校验中间件：在路由边界用 zod schema 校验 body / query / params。
 * 校验失败抛 ZodError，由全局错误处理统一转 400。绝不信任客户端数据。
 */
import { ZodError } from 'zod';

export function validate({ body, query, params } = {}) {
  return (req, res, next) => {
    try {
      if (body) req.body = body.parse(req.body ?? {});
      if (query) {
        const parsed = query.parse(req.query ?? {});
        // Express 5 中 req.query 为只读 getter，挂到 req.validatedQuery 更安全
        req.validatedQuery = parsed;
      }
      if (params) req.params = params.parse(req.params ?? {});
      next();
    } catch (err) {
      next(err);
    }
  };
}

export { ZodError };
export default validate;
