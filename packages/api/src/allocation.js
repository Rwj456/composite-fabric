/**
 * 白胚分配接口（通用）。
 * 面部分配走 greyBatchApi.allocate(batchId, ...)（挂具体批次）；
 * 底部分配走总量池（不挂批次），本文件提供池查询与池分配。
 */
import { request } from '@composite-fabric/api/http';

export const allocationApi = {
  /** 分配明细列表（面部挂批次 / 底部挂客户+色名），query: { page, pageSize, batchId?, customerColorId? } */
  list: (params) => request.get('/allocations', params),

  /** 修改分配匹数：{ rollCount, operator? } */
  update: (id, data) => request.put(`/allocations/${id}`, data),

  /** 撤销分配（回退批次剩余量/池占用） */
  remove: (id) => request.delete(`/allocations/${id}`),

  /** 底部总量池：{ totalRolls, totalWeight, allocatedRolls, allocatedWeight, remainRolls, remainWeight } */
  bottomPool: () => request.get('/allocations/bottom-pool'),

  /** 底部池分配：{ component:'bottom', customerId, bottomColorName, rollCount, allocatedWeight, operator? } */
  create: (data) => request.post('/allocations', data),
};

export default allocationApi;
