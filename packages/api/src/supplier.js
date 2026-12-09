/**
 * 供应商接口。
 * 返回字段为 snake_case（后端直出表列）：
 *   list:    { id, name, contact, phone, status, remark, supplier_type_id, type_name, type_code }
 *   options: [{ id, name, contact, phone, status, supplier_type_id, type_code }]
 */
import { request } from '@composite-fabric/api/http';

export const supplierApi = {
  list: (params) => request.get('/suppliers', params),          // { list, total, page, pageSize }
  /** 供应商下拉；code 为业务环节类型 code（grey/dyeing/brushing/tiedye/composite），传则按类型过滤 */
  options: (code) => request.get('/suppliers/options', code ? { code } : {}),
  detail: (id) => request.get(`/suppliers/${id}`),
  create: (data) => request.post('/suppliers', data),
  update: (id, data) => request.put(`/suppliers/${id}`, data),
  disable: (id) => request.patch(`/suppliers/${id}/disable`),
  remove: (id) => request.delete(`/suppliers/${id}`),
};

/** 供应商类型字典接口 */
export const supplierTypeApi = {
  list: (params) => request.get('/supplier-types', params),     // { list: [{ id, code, name, sort, status }] }
  create: (data) => request.post('/supplier-types', data),
  update: (id, data) => request.put(`/supplier-types/${id}`, data),
  remove: (id) => request.delete(`/supplier-types/${id}`),
};

export default supplierApi;
