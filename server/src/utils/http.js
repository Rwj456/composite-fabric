/**
 * 统一响应体与数值序列化口径。
 * 响应：{ code, message, data }；分页：{ list, total, page, pageSize }。
 * 重量 3 位小数、金额 2 位、比率 4 位小数。SQLite/MySQL 返回的 DECIMAL 可能为字符串，
 * 统一在输出层 toNum 转成数字，避免前端拿到 "495.000" 这种字符串。
 */

export function ok(res, data = null, message = 'ok') {
  return res.json({ code: 0, message, data });
}

export function page(list, total, pageNo, pageSize) {
  return { list, total: Number(total) || 0, page: Number(pageNo) || 1, pageSize: Number(pageSize) || 20 };
}

/** 安全转数字：null/undefined/'' → null；非法 → null */
export function toNum(v) {
  if (v === null || v === undefined || v === '') return null;
  const n = typeof v === 'number' ? v : Number(v);
  return Number.isFinite(n) ? n : null;
}

/** 转数字，默认 0 */
export function toNum0(v) {
  const n = toNum(v);
  return n === null ? 0 : n;
}

/** 保留 n 位小数的数字（避免浮点尾差） */
export function round(v, digits = 3) {
  const n = toNum(v);
  if (n === null) return null;
  const f = 10 ** digits;
  return Math.round((n + Number.EPSILON) * f) / f;
}

/** 把对象中指定字段从字符串转数字 */
export function castNums(row, fields) {
  if (!row || typeof row !== 'object') return row;
  const out = { ...row };
  for (const f of fields) out[f] = toNum(out[f]);
  return out;
}

/** 分页参数解析（page/pageSize 有上限，防大页拖垮数据库） */
export function parsePagination(query, { defaultSize = 20, maxSize = 200 } = {}) {
  const p = Math.max(1, parseInt(query.page, 10) || 1);
  const s = Math.min(maxSize, Math.max(1, parseInt(query.pageSize, 10) || defaultSize));
  return { page: p, pageSize: s, offset: (p - 1) * s, limit: s };
}

/** 生成业务单号：前缀 + YYYYMMDD + 3 位序号 */
export function makeOrderNo(prefix, date = new Date(), seq = 1) {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  return `${prefix}${y}${m}${d}-${String(seq).padStart(3, '0')}`;
}

/** 单号前缀中的日期片段（YYYYMMDD），用于计数当天单号 */
export function ymd(date = new Date()) {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  return `${y}${m}${d}`;
}

export default { ok, page, toNum, toNum0, round, castNums, parsePagination, makeOrderNo, ymd };
