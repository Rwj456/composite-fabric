/**
 * 客户控制器：解析请求 → 调用服务 → 格式化响应。不含业务逻辑。
 */
import { z } from 'zod';
import { ok, parsePagination } from '../../utils/http.js';
import { customerService } from './customer.service.js';

const createSchema = z.object({
  code: z.string().trim().min(1, '客户编码必填').max(32),
  name: z.string().trim().min(1, '客户名称必填').max(128),
  shortName: z.string().trim().max(64).optional().nullable(),
  contact: z.string().trim().max(64).optional().nullable(),
  phone: z.string().trim().max(32).optional().nullable(),
  status: z.coerce.number().int().min(0).max(1).optional(),
  remark: z.string().trim().max(255).optional().nullable(),
});

const updateSchema = createSchema.partial();

const listQuerySchema = z.object({
  page: z.string().optional(),
  pageSize: z.string().optional(),
  keyword: z.string().trim().optional(),
  status: z.string().optional(),
});

export const customerController = {
  list: async (req, res) => {
    const q = req.validatedQuery ?? listQuerySchema.parse(req.query);
    const { page, pageSize, limit, offset } = parsePagination(q);
    const result = await customerService.list({
      keyword: q.keyword, status: q.status, limit, offset, page, pageSize,
    });
    return ok(res, result);
  },

  options: async (req, res) => ok(res, await customerService.options()),

  detail: async (req, res) => ok(res, await customerService.detail(Number(req.params.id))),

  create: async (req, res) => {
    const dto = createSchema.parse(req.body);
    return ok(res, await customerService.create(dto));
  },

  update: async (req, res) => {
    const dto = updateSchema.parse(req.body);
    return ok(res, await customerService.update(Number(req.params.id), dto));
  },

  disable: async (req, res) => ok(res, await customerService.disable(Number(req.params.id))),

  remove: async (req, res) => {
    await customerService.remove(Number(req.params.id));
    return ok(res, true);
  },
};

export { createSchema, updateSchema };
export default customerController;
