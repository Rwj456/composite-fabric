/**
 * 色号接口。
 * 返回字段 snake_case；list 额外带 unit_count（被多少生产单元引用）
 */
import { request } from '@composite-fabric/api/http';

export const colorCodeApi = {
  list: (params) => request.get('/color-codes', params),
  options: () => request.get('/color-codes/options'),
  categories: () => request.get('/color-codes/categories'),   // string[]
  detail: (id) => request.get(`/color-codes/${id}`),
  create: (data) => request.post('/color-codes', data),
  // 色号卡导入：
  //  - 方式一：{ rows: [{ code, name, category }] }
  //  - 方式二：{ content: 'CSV/制表符文本', columns?: {...} }
  // 返回 { created, updated, skipped, failed, errors }
  import: (payload) => request.post('/color-codes/import', payload),
  update: (id, data) => request.put(`/color-codes/${id}`, data),
  remove: (id) => request.delete(`/color-codes/${id}`),
};

export default colorCodeApi;
