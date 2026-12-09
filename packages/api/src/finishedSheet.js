/**
 * 成品细码单接口。
 * - list：分页筛选（keyword/dateFrom/dateTo/customerId），每条含汇总统计与发货组客户摘要
 * - detail：单头 + shipGroups + sections[].rolls[]（驼峰契约）
 * - create/update：整单保存（PUT 覆盖式重建从/行/组）；body 含 shipGroups[] 与 sections[].rolls[]
 * - copy：连发货组与卷归属复制为新单；remove：admin 级联删除
 */
import { request } from '@composite-fabric/api/http';

export const finishedSheetApi = {
  list: (params) => request.get('/finished-sheets', params),
  detail: (id) => request.get(`/finished-sheets/${id}`),
  create: (data) => request.post('/finished-sheets', data),
  update: (id, data) => request.put(`/finished-sheets/${id}`, data),
  copy: (id) => request.post(`/finished-sheets/${id}/copy`),
  remove: (id) => request.delete(`/finished-sheets/${id}`),
};

export default finishedSheetApi;
