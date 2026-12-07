import { z } from 'zod';
import { ok, parsePagination } from '../../utils/http.js';
import { brushingOrderService } from './brushingOrder.service.js';

export const brushingCreateSchema = z.object({
  customerColorId: z.coerce.number().int().positive('请选择生产单元（客户+色号）'),
  dyeingOrderId: z.coerce.number().int().positive().optional().nullable(),
  supplier: z.string().trim().max(128).optional().nullable(),
  width: z.coerce.number().positive().optional().nullable(),
  gramWeight: z.coerce.number().positive().optional().nullable(),
  rollCount: z.coerce.number().int().nonnegative().optional(),
  outputWeight: z.coerce.number().nonnegative().optional().nullable(),
  unitPrice: z.coerce.number().nonnegative().optional().nullable(),
  brushingDate: z.string().trim().max(10).optional().nullable(),
  status: z.coerce.number().int().min(0).max(2).optional(),
  remark: z.string().trim().max(255).optional().nullable(),
  // 显式声明以便拦截「试图手工传加工费/损耗」的请求
  processingFee: z.coerce.number().optional(),
  lossWeight: z.coerce.number().optional(),
  lossRate: z.coerce.number().optional(),
});

export const brushingUpdateSchema = brushingCreateSchema
  .omit({ customerColorId: true, dyeingOrderId: true })
  .partial()
  .extend({
    processingFee: z.coerce.number().optional(),
    lossWeight: z.coerce.number().optional(),
    lossRate: z.coerce.number().optional(),
  });

export const brushingOrderController = {
  list: async (req, res) => {
    const { page, pageSize, limit, offset } = parsePagination(req.query);
    const result = await brushingOrderService.list({
      keyword: req.query.keyword,
      status: req.query.status,
      customerId: req.query.customerId,
      colorCodeId: req.query.colorCodeId,
      limit, offset, page, pageSize,
    });
    return ok(res, result);
  },

  detail: async (req, res) => ok(res, await brushingOrderService.detail(Number(req.params.id))),

  unitLoss: async (req, res) =>
    ok(res, await brushingOrderService.unitLoss(Number(req.params.customerColorId))),

  create: async (req, res) => {
    const dto = brushingCreateSchema.parse(req.body);
    return ok(res, await brushingOrderService.create(dto));
  },

  update: async (req, res) => {
    const dto = brushingUpdateSchema.parse(req.body);
    return ok(res, await brushingOrderService.update(Number(req.params.id), dto));
  },

  remove: async (req, res) => {
    await brushingOrderService.remove(Number(req.params.id));
    return ok(res, true);
  },
};

export default brushingOrderController;
