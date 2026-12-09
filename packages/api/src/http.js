/**
 * 共享 HTTP 客户端（web / mobile 共用，单一数据源）。
 * - 统一响应体 { code, message, data }：code===0 视为成功，直接返回 data
 * - Access Token 放内存（禁止 localStorage），请求自动附加 Bearer 头
 * - 401 自动静默刷新一次并重放原请求（并发去重）；刷新失败则回调未授权处理
 * - 4xx 不重试；5xx / 网络错误自动重试（最多 3 次，指数退避，仅幂等方法）
 * - 错误映射为可读文案（调用方只看到 message 与规范化 code）
 *
 * 注意：baseURL 取自构建期注入的 import.meta.env.VITE_API_BASE_URL，
 * 消费方（Vite）需在 resolve 阶段转换本包，或经各自 vite.config 的 define 注入。
 */
import axios from 'axios';

/** 后端业务错误码（与 server/src/utils/errors.js 对齐，新增码需同步后端） */
export const ErrorCode = Object.freeze({
  VALIDATION: 40000,
  OVER_ALLOCATE: 40001,
  REFERENCED: 40002,
  UNIQUE_CONFLICT: 40009,
  DYEING_EXISTS: 40010,
  BRUSHING_EXISTS: 40011,
  INPUT_WEIGHT_READONLY: 40012,
  FEE_READONLY: 40013,
  COMPOSITE_EXISTS: 40016,
  UNAUTHORIZED: 401,
  FORBIDDEN: 403,
  NOT_FOUND: 404,
  RATE_LIMITED: 42900,
  SERVER: 50000,
});

/** 业务码 → 用户可读兜底文案（后端 message 优先） */
const CODE_MESSAGE = {
  [ErrorCode.OVER_ALLOCATE]: '分配匹数超出该批次剩余匹数',
  [ErrorCode.REFERENCED]: '该记录已被下游引用，无法修改或删除',
  [ErrorCode.UNIQUE_CONFLICT]: '记录已存在，请检查编码是否重复',
  [ErrorCode.DYEING_EXISTS]: '该生产单元已存在印染工单',
  [ErrorCode.BRUSHING_EXISTS]: '该生产单元已存在摇绒工单',
  [ErrorCode.INPUT_WEIGHT_READONLY]: '投入重量由系统自动归集，不可手工修改',
  [ErrorCode.FEE_READONLY]: '加工费由系统按重量计算，不可手工修改',
  [ErrorCode.FORBIDDEN]: '当前账号无此操作权限',
  [ErrorCode.NOT_FOUND]: '请求的资源不存在',
  [ErrorCode.RATE_LIMITED]: '操作过于频繁，请稍后再试',
  [ErrorCode.SERVER]: '服务异常，请稍后重试',
};

/** 规范化错误对象：携带 code / message / httpStatus / raw */
export class ApiError extends Error {
  constructor(message, { code, httpStatus, raw } = {}) {
    super(message);
    this.name = 'ApiError';
    this.code = code;
    this.httpStatus = httpStatus;
    this.raw = raw;
  }
}

const baseURL = import.meta.env?.VITE_API_BASE_URL || '/api';

export const http = axios.create({
  baseURL,
  timeout: 20000,
  // 刷新令牌在 httpOnly Cookie 中，跨源场景需携带
  withCredentials: true,
});

/** 内存态令牌（不落 localStorage / sessionStorage，防 XSS 窃取） */
let accessToken = '';
export const tokenStore = {
  get: () => accessToken,
  set: (t) => { accessToken = t || ''; },
  clear: () => { accessToken = ''; },
};

/** 未授权回调：由消费方 main.js 注册（清会话 + 跳转登录） */
let onUnauthorized = null;
export const setUnauthorizedHandler = (fn) => { onUnauthorized = fn; };

/** 全局错误提示回调：由消费方 main.js 注册（UI 库 Toast/Message） */
let notifyError = null;
export const setErrorNotifier = (fn) => { notifyError = fn; };

http.interceptors.request.use((cfg) => {
  if (accessToken) cfg.headers.Authorization = `Bearer ${accessToken}`;
  return cfg;
});

/* ---------------- 401 刷新与重试 ---------------- */

let refreshing = null; // 并发刷新去重
const MAX_RETRY = 3;

function isRetryable(error, method) {
  // 非幂等请求（POST/PUT/PATCH/DELETE）禁止自动重试：
  // 超时/断网时服务端可能已提交，重放会产生重复工单等脏数据
  const m = (method || 'get').toLowerCase();
  if (!['get', 'head', 'options'].includes(m)) return false;
  const status = error.response?.status;
  if (!status) return true;                    // 网络中断 / 超时
  return status >= 500;                        // 仅 5xx，4xx 不重试
}

function backoff(attempt) {
  return new Promise((r) => setTimeout(r, 300 * 2 ** attempt));
}

async function doRefresh() {
  // 裸 axios，避免拦截器递归
  const res = await axios.post(`${baseURL}/auth/refresh`, null, { withCredentials: true });
  const body = res.data;
  if (body?.code !== 0) throw new ApiError('刷新登录态失败', { code: body?.code });
  tokenStore.set(body.data?.accessToken || '');
  return tokenStore.get();
}

/** 触发一次刷新（并发共享同一 Promise） */
function refreshOnce() {
  if (!refreshing) {
    refreshing = doRefresh().finally(() => { refreshing = null; });
  }
  return refreshing;
}

http.interceptors.response.use(
  (res) => {
    const body = res.data;
    if (body && typeof body === 'object' && 'code' in body) {
      if (body.code === 0) return body.data;
      throw new ApiError(
        body.message || CODE_MESSAGE[body.code] || '请求失败',
        { code: body.code, httpStatus: res.status, raw: body }
      );
    }
    return body;
  },
  async (error) => {
    const { config, response } = error;
    const status = response?.status;
    const original = config || {};

    // 401：尝试静默刷新一次后重放（原请求只重放一次，防死循环）
    if (status === 401 && !original.__isRetry && !String(original.url || '').includes('/auth/')) {
      try {
        await refreshOnce();
        return http({ ...original, __isRetry: true });
      } catch {
        tokenStore.clear();
        onUnauthorized?.();
        return Promise.reject(new ApiError('登录已过期，请重新登录', { code: 401, httpStatus: 401 }));
      }
    }

    // 5xx / 网络错误：指数退避重试（仅幂等方法，见 isRetryable）
    const retryCount = original.__retryCount || 0;
    if (isRetryable(error, original.method) && retryCount < MAX_RETRY && !original.__noRetry) {
      await backoff(retryCount);
      return http({ ...original, __retryCount: retryCount + 1 });
    }

    // 规范化错误
    const body = response?.data;
    const bizCode = body?.code;
    const message = body?.message
      || (status === 403 ? CODE_MESSAGE[ErrorCode.FORBIDDEN] : null)
      || (status === 429 ? CODE_MESSAGE[ErrorCode.RATE_LIMITED] : null)
      || (!status ? '网络连接失败，请检查网络后重试' : null)
      || CODE_MESSAGE[bizCode]
      || '请求失败，请稍后重试';

    const err = new ApiError(message, { code: bizCode, httpStatus: status, raw: body });

    // 401 由未授权处理跳转登录；其余全局提示一次
    if (notifyError && status !== 401 && !original.__silent) notifyError(err.message);
    return Promise.reject(err);
  }
);

/** 便捷方法 */
export const request = {
  get: (url, params, cfg = {}) => http.get(url, { params, ...cfg }),
  post: (url, data, cfg = {}) => http.post(url, data, cfg),
  put: (url, data, cfg = {}) => http.put(url, data, cfg),
  patch: (url, data, cfg = {}) => http.patch(url, data, cfg),
  delete: (url, cfg = {}) => http.delete(url, cfg),
};

export default request;