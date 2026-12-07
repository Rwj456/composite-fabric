/**
 * 类型化错误体系 + 业务错误码。
 * 服务端内部抛出这些错误，由全局错误处理中间件统一转成规范响应，
 * 绝不把堆栈或内部细节暴露给客户端。
 */

export const ErrorCode = Object.freeze({
  OK: 0,
  // 4xxxx：客户端错误
  VALIDATION: 40000,
  ALLOCATION_OVER_ROLL: 40001, // 分配匹数超批次剩余
  ALLOCATION_REFERENCED: 40002, // 分配已被下游引用
  DYEING_EXISTS: 40010, // 生产单元已存在印染工单
  DYEING_INPUT_IMMUTABLE: 40012, // 印染投入重量只读
  BRUSHING_EXISTS: 40011, // 生产单元已存在摇绒工单
  BRUSHING_FEE_IMMUTABLE: 40013, // 摇绒加工费只读
  BRUSHING_NO_GREY: 40014, // 生产单元无白胚分配，无法计算损耗
  DYEING_REQUIRED: 40015, // 摇绒需先开印染工单
  COMPOSITE_EXISTS: 40016, // 生产单元已存在复合工单
  COMPOSITE_FEE_IMMUTABLE: 40017, // 复合加工费只读
  COMPOSITE_NO_BRUSH: 40018, // 生产单元无摇绒产出，无法开复合工单
  TIEDYE_EXISTS: 40019, // 生产单元已存在扎染工单
  TIEDYE_FEE_IMMUTABLE: 40020, // 扎染加工费只读
  TIEDYE_NO_GREY: 40021, // 生产单元无底部白胚分配，无法计算扎染损耗
  COMPOSITE_NO_BOTTOM: 40022, // 生产单元无底部扎染产出，复合缺底部投入
  SHIPMENT_OVER: 40023, // 装车匹数超出复合产出匹数
  DUPLICATE_KEY: 40009, // 唯一键冲突
  UNAUTHORIZED: 40100,
  TOKEN_EXPIRED: 40101,
  FORBIDDEN: 40300,
  NOT_FOUND: 40400,
  RATE_LIMITED: 42900,
  // 5xxxx：服务端错误
  INTERNAL: 50000,
});

/** 业务异常基类 */
export class AppError extends Error {
  constructor(message, { code = ErrorCode.INTERNAL, status = 500, details = null } = {}) {
    super(message);
    this.name = 'AppError';
    this.code = code;
    this.status = status;
    this.details = details;
    this.expose = status < 500; // 5xx 不外泄原始信息
    Error.captureStackTrace?.(this, this.constructor);
  }
}

export class ValidationError extends AppError {
  constructor(message = '参数校验失败', details = null) {
    super(message, { code: ErrorCode.VALIDATION, status: 400, details });
    this.name = 'ValidationError';
  }
}

export class NotFoundError extends AppError {
  constructor(message = '资源不存在') {
    super(message, { code: ErrorCode.NOT_FOUND, status: 404 });
    this.name = 'NotFoundError';
  }
}

export class ConflictError extends AppError {
  constructor(message = '数据冲突', code = ErrorCode.DUPLICATE_KEY) {
    super(message, { code, status: 400 });
    this.name = 'ConflictError';
  }
}

export class BusinessError extends AppError {
  constructor(message, code) {
    super(message, { code, status: 400 });
    this.name = 'BusinessError';
  }
}

export class UnauthorizedError extends AppError {
  constructor(message = '未登录或登录已过期', code = ErrorCode.UNAUTHORIZED) {
    super(message, { code, status: 401 });
    this.name = 'UnauthorizedError';
  }
}

export class ForbiddenError extends AppError {
  constructor(message = '无权限执行该操作') {
    super(message, { code: ErrorCode.FORBIDDEN, status: 403 });
    this.name = 'ForbiddenError';
  }
}
