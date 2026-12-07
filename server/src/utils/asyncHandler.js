/**
 * Express 4 不自动捕获 async 处理器抛出的异常。
 * 本模块把 async 控制器包一层，把 rejection 转交给 next(err)，
 * 保证统一走全局错误处理中间件，不会出现请求挂死 + unhandledRejection。
 */

export function asyncHandler(fn) {
  return (req, res, next) => Promise.resolve(fn(req, res, next)).catch(next);
}

/** 批量包装一个控制器对象上的所有函数（跳过非函数字段） */
export function wrapController(controller) {
  const out = {};
  for (const [key, value] of Object.entries(controller)) {
    out[key] = typeof value === 'function' ? asyncHandler(value) : value;
  }
  return out;
}

export default asyncHandler;
