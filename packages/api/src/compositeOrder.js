/**
 * 复合工单接口 ★损耗计算核心（链路末环）。
 * 口径：投入 = 该生产单元摇绒后总重量（后端快照，只读）
 *   lossWeight = 摇绒后重量 − 复合后重量；lossRate = lossWeight / 摇绒后重量
 * 口径（A4 同源）：加工费 = 复合单价 × 复合后总重量（后端算，禁止前端传）
 * 规则：一个生产单元最多一张复合工单（重复 → 40016）
 */
import { request } from '@composite-fabric/api/http';

export const compositeOrderApi = {
  list: (params) => request.get('/composite-orders', params),

  /**
   * 复合基数据（不落库）：按生产单元取摇绒后重量作为投入。
   * 返回 { customerColorId, customerName, colorCode, brushOrderNo,
   *        brushWeight, hasBrushing, hasComposite }
   */
  unitInfo: (customerColorId) =>
    request.get(`/composite-orders/unit-info/${customerColorId}`),

  detail: (id) => request.get(`/composite-orders/${id}`),

  // { customerColorId, brushingOrderId?, supplier?, processType?, width?, gramWeight?,
  //   meterCount?, outputWeight?, outputRollCount?, unitPrice?, materialCost?, compositeDate?, status?, remark? }
  create: (data) => request.post('/composite-orders', data),
  update: (id, data) => request.put(`/composite-orders/${id}`, data),
  remove: (id) => request.delete(`/composite-orders/${id}`),

  // ---- 装车（发货）登记 ----
  listShipments: (id) => request.get(`/composite-orders/${id}/shipments`),
  // { rolls, weight, shipDate?, remark? }
  addShipment: (id, data) => request.post(`/composite-orders/${id}/shipments`, data),
  removeShipment: (id, shipmentId) => request.delete(`/composite-orders/${id}/shipments/${shipmentId}`),

  /** 成品库存（按生产单元汇总：复合产出 − 已装车 = 库存） */
  productStock: () => request.get('/composite-orders/product-stock'),
};

export default compositeOrderApi;
