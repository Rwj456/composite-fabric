/**
 * 复合工单公共口径：工艺类型字典 + 估算公式。
 */

/** 复合工艺类型（存储 code，展示 label） */
export const PROCESS_TYPE_OPTIONS = [
  { value: 'flame', label: '火焰复合' },
  { value: 'glue', label: '胶水复合' },
  { value: 'oil', label: '油胶复合' },
  { value: 'other', label: '其他工艺' },
];

export const PROCESS_TYPE_LABEL = Object.fromEntries(
  PROCESS_TYPE_OPTIONS.map((o) => [o.value, o.label])
);

/**
 * 按米数估算复合后重量(kg)：
 *   重量 = 米数 × 门幅(m) × 克重(g/m²) ÷ 1000
 * 门幅/克重缺失时返回 null。
 */
export function estimateWeightFromMeters(meterCount, widthCm, gramWeight) {
  const m = Number(meterCount);
  const w = Number(widthCm);
  const g = Number(gramWeight);
  if (!(m > 0) || !(w > 0) || !(g > 0)) return null;
  return Math.round(m * (w / 100) * (g / 1000) * 1000) / 1000;
}
