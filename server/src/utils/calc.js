/**
 * 业务计算工具：严格实现设计稿口径。
 *  - 单匹重量 = 批次总重量 / 批次总匹数（等重假设，A2）
 *  - 分配重量 = 单匹重量 × 分配匹数（落库快照）
 *  - W_grey(U) = 该生产单元所有分配重量之和
 *  - 损耗重量 = W_grey(U) − 摇绒后总重量
 *  - 损耗率  = 损耗重量 / W_grey(U)      （分母是该生产单元白胚重量，R5）
 *  - 摇绒加工费 = 摇绒单价 × 摇绒后总重量  （A4 默认按重量计价）
 * 重量保留 3 位、比率 4 位、金额 2 位。
 */
import { round, toNum, toNum0 } from './http.js';

/** 单匹重量：批次总重量 ÷ 批次总匹数 */
export function calcUnitWeight(totalWeight, rollCount) {
  const w = toNum0(totalWeight);
  const r = toNum0(rollCount);
  if (r <= 0) return 0;
  return round(w / r, 4);
}

/** 分配重量：单匹重量 × 分配匹数 */
export function calcAllocatedWeight(unitWeight, rollCount) {
  return round(toNum0(unitWeight) * toNum0(rollCount), 3);
}

/** 损耗重量与损耗率 */
export function calcLoss(greyWeight, outputWeight) {
  const g = toNum0(greyWeight);
  const o = toNum0(outputWeight);
  const lossWeight = round(g - o, 3);
  const lossRate = g === 0 ? null : round((g - o) / g, 4);
  return { lossWeight, lossRate };
}

/** 摇绒加工费：单价 × 摇绒后总重量 */
export function calcProcessingFee(unitPrice, outputWeight) {
  const p = toNum(unitPrice);
  if (p === null) return null;
  return round(p * toNum0(outputWeight), 2);
}

/** 白胚总价：单价 × 总重量 */
export function calcTotalAmount(unitPrice, totalWeight) {
  const p = toNum(unitPrice);
  if (p === null) return null;
  return round(p * toNum0(totalWeight), 2);
}

/** 损耗率分档：good / warn / bad（bad 含负损耗） */
export function lossLevel(lossRate, thresholds) {
  const r = toNum(lossRate);
  if (r === null) return null;
  if (r < 0) return 'bad';
  if (r <= thresholds.good) return 'good';
  if (r <= thresholds.warn) return 'warn';
  return 'bad';
}

export default {
  calcUnitWeight,
  calcAllocatedWeight,
  calcLoss,
  calcProcessingFee,
  calcTotalAmount,
  lossLevel,
};
