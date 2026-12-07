/**
 * 数值与业务计算工具。
 * 严格对齐设计稿数字规范：
 *   重量 3 位小数 · 金额 2 位小数 · 比率 4 位小数（展示为百分比保留 2 位）
 *   全站统一等宽字体 + 右对齐（见 .xl-num）
 * 损耗分档（全站唯一实现，禁止各处硬编码阈值）：
 *   ≤5% → good（绿） / 5%~10% → warn（黄） / >10% 或 <0 → bad（红）
 */

export const LOSS_GOOD_MAX = 0.05;
export const LOSS_WARN_MAX = 0.1;

/** 通用四舍五入（避免浮点误差尾巴） */
export function round(value, digits = 2) {
  const n = Number(value);
  if (!Number.isFinite(n)) return null;
  const f = 10 ** digits;
  return Math.round((n + Number.EPSILON) * f) / f;
}

/** 安全转数字，空值 → 0 */
export function num(value) {
  const n = Number(value);
  return Number.isFinite(n) ? n : 0;
}

/** 重量格式化：3 位小数 */
export const fmtWeight = (v) => {
  if (v === null || v === undefined || v === '') return '—';
  const n = Number(v);
  return Number.isFinite(n) ? n.toFixed(3) : '—';
};

/** 金额格式化：2 位小数 */
export const fmtMoney = (v) => {
  if (v === null || v === undefined || v === '') return '—';
  const n = Number(v);
  return Number.isFinite(n) ? n.toFixed(2) : '—';
};

/** 比率格式化：4 位小数（原始比率，非百分比） */
export const fmtRate = (v) => {
  if (v === null || v === undefined || v === '') return '—';
  const n = Number(v);
  return Number.isFinite(n) ? n.toFixed(4) : '—';
};

/** 百分比格式化：比率 ×100 后 2 位小数，带 % */
export const fmtPercent = (v, digits = 2) => {
  if (v === null || v === undefined || v === '') return '—';
  const n = Number(v);
  return Number.isFinite(n) ? `${(n * 100).toFixed(digits)}%` : '—';
};

/** 整数格式化：千分位 */
export const fmtInt = (v) => {
  if (v === null || v === undefined || v === '') return '—';
  const n = Number(v);
  return Number.isFinite(n) ? n.toLocaleString('zh-CN') : '—';
};

/**
 * 损耗分档：good | warn | bad | none
 * 与后端 lossLevel() 口径一致
 */
export function lossLevel(rate) {
  if (rate === null || rate === undefined || rate === '') return 'none';
  const r = Number(rate);
  if (!Number.isFinite(r)) return 'none';
  if (r < 0 || r > LOSS_WARN_MAX) return 'bad';
  if (r > LOSS_GOOD_MAX) return 'warn';
  return 'good';
}

export const LOSS_LEVEL_TEXT = { good: '正常', warn: '偏高', bad: '异常', none: '—' };

/** 分档 → 状态标签类型（Element Plus tag type） */
export const LOSS_TAG_TYPE = { good: 'success', warn: 'warning', bad: 'danger', none: 'info' };

/* ---------------- 业务口径计算（与后端一致的纯函数，用于实时预览） ---------------- */

/** 缩率/损耗率 = (白胚重量 − 成品/摇绒后重量) ÷ 白胚重量 */
export function calcLossRate(greyWeight, outWeight) {
  const g = num(greyWeight);
  const o = num(outWeight);
  if (g <= 0) return { lossWeight: null, lossRate: null };
  return { lossWeight: round(g - o, 3), lossRate: round((g - o) / g, 4) };
}

/** 白胚单匹重量 = 批次总重量 ÷ 批次总匹数（A2 口径） */
export function calcUnitWeight(totalWeight, rollCount) {
  const t = num(totalWeight);
  const r = num(rollCount);
  return r > 0 ? round(t / r, 4) : 0;
}

/** 白胚总价 = 单价 × 总重量（可覆盖，A1 口径） */
export function calcTotalAmount(unitPrice, totalWeight) {
  return round(num(unitPrice) * num(totalWeight), 2);
}

/** 摇绒加工费 = 摇绒单价 × 摇绒后总重量（A4 口径） */
export function calcProcessingFee(unitPrice, outputWeight) {
  return round(num(unitPrice) * num(outputWeight), 2);
}

/* ---------------- 状态标签映射（全站统一） ---------------- */

/**
 * 状态文字 → 标签类型。
 * 已采购/待生产 → info；部分分配/生产中/印染中/摇绒中/待印染/待摇绒 → warning；
 * 已分配完/已完成/已印染 → success；损耗异常 → danger
 */
const STATUS_TAG = {
  已采购: 'info',
  待生产: 'info',
  部分分配: 'warning',
  生产中: 'warning',
  印染中: 'warning',
  摇绒中: 'warning',
  待印染: 'warning',
  待摇绒: 'warning',
  已分配完: 'success',
  已完成: 'success',
  已印染: 'success',
};

export function statusTagType(label) {
  return STATUS_TAG[label] || 'info';
}

/** 菜单/表格通用：Date / 字符串 → YYYY-MM-DD */
export function fmtDate(value) {
  if (!value) return '—';
  const s = String(value);
  return s.length >= 10 ? s.slice(0, 10) : s;
}

/** YYYY-MM-DD HH:mm */
export function fmtDateTime(value) {
  if (!value) return '—';
  const s = String(value).replace('T', ' ');
  return s.length >= 16 ? s.slice(0, 16) : s;
}
