/**
 * 供应商类型控制器：解析请求 → 调用服务 → 格式化响应。不含业务逻辑。
 */
import { z } from 'zod';
import { ok } from '../../utils/http.js';
import { supplierTypeService } from './supplierType.service.js';

const createSchema = z.object({
  name: z.string().trim().min(1, '类型名称必填').max(64),
  // 仅管理员明确指定时使用；缺省自动生成（自定义类型不与业务环节绑定）
  code: z.string().trim().regex(/^[a-z][a-z0-9_]{1,31}$/, '编码须为小写字母开头的 2~32 位字母/数字/下划线').optional(),
  sort: z.coerce.number().int().min(0).max(9999).optional(),
  remark: z.string().trim().max(255).optional().nullable(),
});

const updateSchema = z.object({
  name: z.string().trim().min(1, '类型名称必填').max(64).optional(),
  sort: z.coerce.number().int().min(0).max(9999).optional(),
  status: z.coerce.number().int().min(0).max(1).optional(),
  remark: z.string().trim().max(255).optional().nullable(),
});

const listQuerySchema = z.object({
  status: z.string().optional(),
});

export const supplierTypeController = {
  list: async (req, res) => {
    const q = req.validatedQuery ?? listQuerySchema.parse(req.query);
    let list = await supplierTypeService.list();
    if (q.status !== undefined && q.status !== '') {
      list = list.filter((t) => Number(t.status) === Number(q.status));
    }
    return ok(res, { list, total: list.length });
  },

  create: async (req, res) => {
    const dto = createSchema.parse(req.body);
    return ok(res, await supplierTypeService.create(dto));
  },

  update: async (req, res) => {
    const dto = updateSchema.parse(req.body);
    return ok(res, await supplierTypeService.update(Number(req.params.id), dto));
  },

  remove: async (req, res) => {
    await supplierTypeService.remove(Number(req.params.id));
    return ok(res, true);
  },
};

export { createSchema, updateSchema };
export default supplierTypeController;
