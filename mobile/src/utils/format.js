/**
 * 移动端格式化工具。
 */

/** 格式化百分比（0.0523 → '5.23%'） */
export function fmtPercent(val, decimals = 2) {
  if (val === null || val === undefined) return '—';
  return (val * 100).toFixed(decimals) + '%';
}

/** 格式化重量（kg，保留1位小数） */
export function fmtWeight(val) {
  if (val === null || val === undefined) return '—';
  return Number(val).toFixed(1);
}

/** 格式化数字（千分位） */
export function fmtNum(val, decimals = 0) {
  if (val === null || val === undefined) return '—';
  return Number(val).toFixed(decimals).replace(/\B(?=(\d{3})+(?!\d))/g, ',');
}

/** 损耗等级文案 */
export const LOSS_LEVEL_TEXT = {
  good: '正常',
  warn: '偏高',
  bad: '异常',
  none: '—',
};

/** 损耗等级颜色 class */
export const LOSS_LEVEL_CLASS = {
  good: 'is-good',
  warn: 'is-warn',
  bad: 'is-bad',
  none: 'is-none',
};

/** 状态文案 */
export const STATUS_TEXT = {
  dyeing: { 0: '待印染', 1: '印染中', 2: '已印染' },
  brushing: { 0: '待摇绒', 1: '摇绒中', 2: '已完成' },
  composite: { 0: '待复合', 1: '复合中', 2: '已复合' },
  tiedye: { 0: '待扎染', 1: '扎染中', 2: '已扎染' },
  greyBatch: { 0: '待分配', 1: '部分分配', 2: '已分配完' },
};

/** 状态标签类型 */
export const STATUS_TAG = {
  dyeing: { 0: 'warning', 1: 'warning', 2: 'success' },
  brushing: { 0: 'warning', 1: 'warning', 2: 'success' },
  composite: { 0: 'warning', 1: 'warning', 2: 'success' },
  tiedye: { 0: 'warning', 1: 'warning', 2: 'success' },
  greyBatch: { 0: 'warning', 1: 'warning', 2: 'success' },
};