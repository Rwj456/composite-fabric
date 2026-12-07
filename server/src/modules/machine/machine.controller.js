/**
 * 机台控制器：解析请求 → 调用服务 → 格式化响应。不含业务逻辑。
 */
import { z } from 'zod';
import { ok } from '../../utils/http.js';
import { machineService } from './machine.service.js';

const createSchema = z.object({
  name: z.string().trim().min(1, '机台名称必填').max(64),
  sort: z.coerce.number().int().min(0).max(9999).optional(),
  remark: z.string().trim().max(255).optional().nullable(),
});

const updateSchema = z.object({
  name: z.string().trim().min(1, '机台名称必填').max(64).optional(),
  sort: z.coerce.number().int().min(0).max(9999).optional(),
  status: z.coerce.number().int().min(0).max(1).optional(),
  remark: z.string().trim().max(255).optional().nullable(),
});

export const machineController = {
  list: async (req, res) => ok(res, await machineService.list()),

  options: async (req, res) => ok(res, await machineService.options()),

  create: async (req, res) => {
    const dto = createSchema.parse(req.body);
    return ok(res, await machineService.create(dto));
  },

  update: async (req, res) => {
    const dto = updateSchema.parse(req.body);
    return ok(res, await machineService.update(Number(req.params.id), dto));
  },

  disable: async (req, res) => ok(res, await machineService.disable(Number(req.params.id))),

  remove: async (req, res) => {
    await machineService.remove(Number(req.params.id));
    return ok(res, true);
  },
};

export { createSchema, updateSchema };
export default machineController;
