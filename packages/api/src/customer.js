/**
 * 客户接口。
 * 返回字段为 snake_case（后端直出表列）：id, code, name, short_name, contact, phone, status, remark
 */
import { request } from '@composite-fabric/api/http';

export const customerApi = {
  list: (params) => request.get('/customers', params),          // { list, total, page, pageSize }
  options: () => request.get('/customers/options'),             // [{ id, code, name, short_name, status }]
  detail: (id) => request.get(`/customers/${id}`),
  create: (data) => request.post('/customers', data),
  update: (id, data) => request.put(`/customers/${id}`, data),
  disable: (id) => request.patch(`/customers/${id}/disable`),
  remove: (id) => request.delete(`/customers/${id}`),
};

export default customerApi;
