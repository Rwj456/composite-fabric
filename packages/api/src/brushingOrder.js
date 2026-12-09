/**
 * 摇绒工单接口 ★损耗计算核心。
 * 口径（R5）：损耗分母 = 该生产单元白胚总重量 W_grey(U)
 *   lossWeight = W_grey(U) − outputWeight；lossRate = lossWeight / W_grey(U)
 * 口径（R11/A4）：加工费 = 摇绒单价 × 摇绒后总重量（后端算，禁止前端传）
 * 规则（R10/A5）：一个生产单元最多一张摇绒工单（重复 → 40011）
 */
import { request } from '@composite-fabric/api/http';

export const brushingOrderApi = {
  list: (params) => request.get('/brushing-orders', params),

  /**
   * 实时损耗测算（不落库）：按生产单元归集白胚重量，并给出当前损耗。
   * 返回 { customerColorId, customerName, colorCode, greyWeight, brushWeight,
   *        lossWeight, lossRate, lossLevel, hasBrushing }
   * 注意：入参只有 customerColorId；摇绒后重量由前端本地参与计算预览。
   */
  unitLoss: (customerColorId) =>
    request.get(`/brushing-orders/unit-loss/${customerColorId}`),

  detail: (id) => request.get(`/brushing-orders/${id}`),

  // { customerColorId, dyeingOrderId?, supplier?, width?, gramWeight?,
  //   rollCount?, outputWeight?, unitPrice?, brushingDate?, status?, remark? }
  create: (data) => request.post('/brushing-orders', data),
  update: (id, data) => request.put(`/brushing-orders/${id}`, data),
  remove: (id) => request.delete(`/brushing-orders/${id}`),
};

export default brushingOrderApi;
