import { z } from 'zod';
import { ok, parsePagination } from '../../utils/http.js';
import { customerColorService } from './customerColor.service.js';

const createSchema = z.object({
  customerId: z.coerce.number().int().positive('请选择客户'),
  colorCodeId: z.coerce.number().int().positive('请选择色号'),
  demandRemark: z.string().trim().max(255).optional().nullable(),
  status: z.coerce.number().int().min(0).max(2).optional(),
});

const batchSchema = z.object({
  customerId: z.coerce.number().int().positive(),
  colorCodeIds: z.array(z.coerce.number().int().positive()).min(1, '至少选择一个色号'),
  demandRemark: z.string().trim().max(255).optional().nullable(),
});

const updateSchema = z.object({
  demandRemark: z.string().trim().max(255).optional().nullable(),
  status: z.coerce.number().int().min(0).max(2).optional(),
});

export const customerColorController = {
  list: async (req, res) => {
    const { page, pageSize, limit, offset } = parsePagination(req.query);
    const result = await customerColorService.list({
      customerId: req.query.customerId,
      colorCodeId: req.query.colorCodeId,
      status: req.query.status,
      keyword: req.query.keyword,
      limit, offset, page, pageSize,
    });
    return ok(res, result);
  },

  selector: async (req, res) => ok(res, await customerColorService.selector()),
  matrix: async (req, res) => ok(res, await customerColorService.matrix()),
  detail: async (req, res) => ok(res, await customerColorService.detail(Number(req.params.id))),

  create: async (req, res) => {
    const dto = createSchema.parse(req.body);
    return ok(res, await customerColorService.create(dto));
  },

  batchCreate: async (req, res) => {
    const dto = batchSchema.parse(req.body);
    return ok(res, await customerColorService.batchCreate(dto));
  },

  update: async (req, res) => {
    const dto = updateSchema.parse(req.body);
    return ok(res, await customerColorService.update(Number(req.params.id), dto));
  },

  remove: async (req, res) => {
    await customerColorService.remove(Number(req.params.id));
    return ok(res, true);
  },
};

export { createSchema, batchSchema, updateSchema };
export default customerColorController;
