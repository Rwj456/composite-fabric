/**
 * 生产单元（客户 + 色号）接口。
 * - list/detail 走 decorate()，字段为 snake_case，含 customer_name / color_code /
 *   gray_weight / brush_weight / loss_rate / loss_level / status_label 等
 * - selector() 为 camelCase 下拉专用：{ id, label, customerId, colorCodeId, statusLabel }
 * - matrix() 为矩阵页数据
 */
import { request } from '@composite-fabric/api/http';

export const customerColorApi = {
  list: (params) => request.get('/customer-colors', params),
  selector: () => request.get('/customer-colors/selector'),
  matrix: (params) => request.get('/customer-colors/matrix', params),
  detail: (id) => request.get(`/customer-colors/${id}`),
  create: (data) => request.post('/customer-colors', data),
  // 批量挂接：{ customerId, colorCodeIds: [], demandRemark? }
  batchCreate: (data) => request.post('/customer-colors/batch', data),
  update: (id, data) => request.put(`/customer-colors/${id}`, data),
  remove: (id) => request.delete(`/customer-colors/${id}`),
};

export default customerColorApi;
