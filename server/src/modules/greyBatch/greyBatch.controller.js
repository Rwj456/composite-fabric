import { z } from 'zod';
import { ok, parsePagination } from '../../utils/http.js';
import { greyBatchService } from './greyBatch.service.js';

export const createSchema = z.object({
  batchNo: z.string().trim().min(1, '批次号必填').max(64),
  component: z.enum(['face', 'bottom']).default('face'),
  supplier: z.string().trim().max(128).optional().nullable(),
  unitPrice: z.coerce.number().nonnegative('单价不能为负').optional().nullable(),
  width: z.coerce.number().positive().optional().nullable(),
  gramWeight: z.coerce.number().positive().optional().nullable(),
  rollCount: z.coerce.number().int().nonnegative('匹数不能为负'),
  totalWeight: z.coerce.number().nonnegative('总重量不能为负'),
  totalAmount: z.coerce.number().nonnegative().optional().nullable(),
  // 来源机台（选填；内部资产，只能从机台字典选择）
  machineId: z.coerce.number().int().positive().optional().nullable(),
  purchaseDate: z.string().trim().max(10).optional().nullable(),
  remark: z.string().trim().max(255).optional().nullable(),
});

export const updateSchema = createSchema.partial();

export const greyBatchController = {
  list: async (req, res) => {
    const { page, pageSize, limit, offset } = parsePagination(req.query);
    const result = await greyBatchService.list({
      keyword: req.query.keyword,
      supplier: req.query.supplier,
      component: req.query.component,
      status: req.query.status,
      dateFrom: req.query.dateFrom,
      dateTo: req.query.dateTo,
      machineId: req.query.machineId,
      limit, offset, page, pageSize,
    });
    return ok(res, result);
  },

  inventory: async (req, res) => ok(res, await greyBatchService.inventory({
    keyword: req.query.keyword,
    supplier: req.query.supplier,
    component: req.query.component,
    dateFrom: req.query.dateFrom,
    dateTo: req.query.dateTo,
    machineId: req.query.machineId,
  })),
  suppliers: async (req, res) => ok(res, await greyBatchService.suppliers()),
  detail: async (req, res) => ok(res, await greyBatchService.detail(Number(req.params.id))),

  create: async (req, res) => {
    const dto = createSchema.parse(req.body);
    return ok(res, await greyBatchService.create(dto));
  },

  update: async (req, res) => {
    const dto = updateSchema.parse(req.body);
    return ok(res, await greyBatchService.update(Number(req.params.id), dto));
  },

  remove: async (req, res) => {
    await greyBatchService.remove(Number(req.params.id));
    return ok(res, true);
  },
};

export default greyBatchController;
