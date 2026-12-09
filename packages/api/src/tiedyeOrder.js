/**
 * 扎染工单接口（底部组分：客户+色名）★损耗计算核心。
 * 口径：投入匹数 → 投入重量（池平均单匹重推算/手输）→ 扎染后匹数/重量（产出）
 *   lossWeight = 投入重量 − 扎染后重量；lossRate = lossWeight / 投入重量
 * 口径（A4 同源）：加工费 = 扎染单价 × 扎染后总重量（单价独立计价，后端算，禁止前端传）
 * 库存账：产出入账、复合出账，库存 = 产出 − 已用（按客户+色名聚合）
 */
import { request } from '@composite-fabric/api/http';

export const tiedyeOrderApi = {
  list: (params) => request.get('/tiedye-orders', params),

  /**
   * 扎染库存账（按客户+色名）。
   * @param {number} [customerId] 缺省查全部
   * @returns [{ customerId, customerName, colorName, outputRolls, outputWeight, usedRolls, usedWeight, stockRolls, stockWeight }]
   */
  stock: (customerId) => request.get('/tiedye-orders/stock', customerId ? { customerId } : {}),

  /** 历史色名（按客户收集，供 allow-create 下拉） */
  colorNames: (customerId) => request.get('/tiedye-orders/color-names', { customerId }),

  /** 底部色名库存选项（某客户下有可用库存，供复合工单出账配对） */
  bottomOptions: (customerId) => request.get('/tiedye-orders/bottom-options', { customerId }),

  detail: (id) => request.get(`/tiedye-orders/${id}`),

  // { customerId, colorName, inputRollCount, inputWeight?, outputRollCount?, outputWeight?,
  //   unitPrice?, tieDyeDate?, status?, remark? }
  create: (data) => request.post('/tiedye-orders', data),
  update: (id, data) => request.put(`/tiedye-orders/${id}`, data),
  remove: (id) => request.delete(`/tiedye-orders/${id}`),
};

export default tiedyeOrderApi;
