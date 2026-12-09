/**
 * 白胚采购批次接口。
 * - list/detail 走 decorate()，snake_case：unit_price, total_weight, unit_weight(单匹重量),
 *   allocated_roll_count, remain_roll_count, allocation_count, status_label
 * - inventory() 为 camelCase 汇总：{ batchCount, totalRolls, totalWeight, allocatedRolls,
 *   allocatedWeight, remainRolls, remainWeight }
 * 业务口径：总价 = 单价 × 总重量（可覆盖）；单匹重量 = 总重量 ÷ 匹数
 */
import { request } from '@composite-fabric/api/http';

export const greyBatchApi = {
  list: (params) => request.get('/grey-batches', params),
  /** 库存汇总（可传筛选：keyword/supplier/component/dateFrom/dateTo，与列表口径一致） */
  inventory: (params) => request.get('/grey-batches/inventory', params),
  suppliers: () => request.get('/grey-batches/suppliers'),   // string[]
  detail: (id) => request.get(`/grey-batches/${id}`),
  create: (data) => request.post('/grey-batches', data),
  update: (id, data) => request.put(`/grey-batches/${id}`, data),
  remove: (id) => request.delete(`/grey-batches/${id}`),

  // 该批次下的分配明细 → { batch: {...camelCase 汇总}, list: [...snake_case 明细] }
  listAllocations: (id) => request.get(`/grey-batches/${id}/allocations`),
  // 对某批次发起分配：{ customerColorId, rollCount, operator? }
  allocate: (id, data) => request.post(`/grey-batches/${id}/allocations`, data),
};

export default greyBatchApi;
