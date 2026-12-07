/**
 * 供应商控制器：解析请求 → 调用服务 → 格式化响应。不含业务逻辑。
 */
import { z } from 'zod';
import { ok, parsePagination } from '../../utils/http.js';
import { supplierService } from './supplier.service.js';

const createSchema = z.object({
  name: z.string().trim().min(1, '供应商名称必填').max(128),
  contact: z.string().trim().max(64).optional().nullable(),
  phone: z.string().trim().max(32).optional().nullable(),
  status: z.coerce.number().int().min(0).max(1).optional(),
  remark: z.string().trim().max(255).optional().nullable(),
  // 单一类型；null = 未分类
  supplierTypeId: z.coerce.number().int().positive().optional().nullable(),
});

const updateSchema = createSchema.partial();

const listQuerySchema = z.object({
  page: z.string().optional(),
  pageSize: z.string().optional(),
  keyword: z.string().trim().optional(),
  status: z.string().optional(),
  typeId: z.string().optional(),
});

const optionsQuerySchema = z.object({
  // 业务环节类型 code（grey/dyeing/brushing/tiedye/composite）
  code: z.string().trim().max(32).optional(),
});

export const supplierController = {
  list: async (req, res) => {
    const q = req.validatedQuery ?? listQuerySchema.parse(req.query);
    const { page, pageSize, limit, offset } = parsePagination(q);
    const result = await supplierService.list({
      keyword: q.keyword, status: q.status, typeId: q.typeId, limit, offset, page, pageSize,
    });
    return ok(res, result);
  },

  options: async (req, res) => {
    const q = req.validatedQuery ?? optionsQuerySchema.parse(req.query);
    return ok(res, await supplierService.options(q.code));
  },

  detail: async (req, res) => ok(res, await supplierService.detail(Number(req.params.id))),

  create: async (req, res) => {
    const dto = createSchema.parse(req.body);
    return ok(res, await supplierService.create(dto));
  },

  update: async (req, res) => {
    const dto = updateSchema.parse(req.body);
    return ok(res, await supplierService.update(Number(req.params.id), dto));
  },

  disable: async (req, res) => ok(res, await supplierService.disable(Number(req.params.id))),

  remove: async (req, res) => {
    await supplierService.remove(Number(req.params.id));
    return ok(res, true);
  },
};

export { createSchema, updateSchema };
export default supplierController;
