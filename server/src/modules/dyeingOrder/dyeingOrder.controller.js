import { z } from 'zod';
import { ok, parsePagination } from '../../utils/http.js';
import { dyeingOrderService } from './dyeingOrder.service.js';

export const dyeingCreateSchema = z.object({
  customerColorId: z.coerce.number().int().positive('请选择生产单元（客户+色号）'),
  supplier: z.string().trim().max(128).optional().nullable(),
  unitPrice: z.coerce.number().nonnegative().optional().nullable(),
  width: z.coerce.number().positive().optional().nullable(),
  dyeingDate: z.string().trim().max(10).optional().nullable(),
  status: z.coerce.number().int().min(0).max(2).optional(),
  remark: z.string().trim().max(255).optional().nullable(),
});

export const dyeingUpdateSchema = z.object({
  supplier: z.string().trim().max(128).optional().nullable(),
  unitPrice: z.coerce.number().nonnegative().optional().nullable(),
  width: z.coerce.number().positive().optional().nullable(),
  dyeingDate: z.string().trim().max(10).optional().nullable(),
  status: z.coerce.number().int().min(0).max(2).optional(),
  remark: z.string().trim().max(255).optional().nullable(),
  // 显式声明以便拦截「试图改投入重量」的请求并给出业务错误码
  inputWeight: z.coerce.number().optional(),
});

export const dyeingOrderController = {
  list: async (req, res) => {
    const { page, pageSize, limit, offset } = parsePagination(req.query);
    const result = await dyeingOrderService.list({
      keyword: req.query.keyword,
      status: req.query.status,
      customerId: req.query.customerId,
      colorCodeId: req.query.colorCodeId,
      limit, offset, page, pageSize,
    });
    return ok(res, result);
  },

  detail: async (req, res) => ok(res, await dyeingOrderService.detail(Number(req.params.id))),

  create: async (req, res) => {
    const dto = dyeingCreateSchema.parse(req.body);
    return ok(res, await dyeingOrderService.create(dto));
  },

  update: async (req, res) => {
    const dto = dyeingUpdateSchema.parse(req.body);
    return ok(res, await dyeingOrderService.update(Number(req.params.id), dto));
  },

  remove: async (req, res) => {
    await dyeingOrderService.remove(Number(req.params.id));
    return ok(res, true);
  },
};

export default dyeingOrderController;
