/**
 * 印染工单接口。
 * 关键口径（A3/D7）：投入重量 inputWeight 由后端自动归集该生产单元全部白胚分配重量，
 * 前端禁止传递（传了会触发 40012）；印染总重量恒等于投入重量。
 * 规则（R9/A5）：一个生产单元最多一张印染工单（重复开单 → 40010）。
 */
import { request } from '@composite-fabric/api/http';

export const dyeingOrderApi = {
  list: (params) => request.get('/dyeing-orders', params),
  detail: (id) => request.get(`/dyeing-orders/${id}`),
  // { customerColorId, supplier?, unitPrice?, width?, dyeingDate?, status?, remark? }
  create: (data) => request.post('/dyeing-orders', data),
  // 注意：不要传 inputWeight
  update: (id, data) => request.put(`/dyeing-orders/${id}`, data),
  remove: (id) => request.delete(`/dyeing-orders/${id}`),
};

export default dyeingOrderApi;
