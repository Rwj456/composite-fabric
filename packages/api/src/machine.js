/**
 * 机台接口（内部资产字典）。
 * list 返回带批次统计：{ id, name, sort, status, remark, batch_count, total_rolls, total_weight, total_amount }
 * "未指定机台"聚合行 name='未指定机台'、unassigned=true。
 */
import { request } from '@composite-fabric/api/http';

export const machineApi = {
  list: () => request.get('/machines'),
  /** 启用机台下拉（入库表单用，不支持随手新建） */
  options: () => request.get('/machines/options'),
  create: (data) => request.post('/machines', data),
  update: (id, data) => request.put(`/machines/${id}`, data),
  disable: (id) => request.patch(`/machines/${id}/disable`),
  remove: (id) => request.delete(`/machines/${id}`),
};

export default machineApi;
