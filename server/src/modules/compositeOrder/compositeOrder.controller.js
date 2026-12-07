import { z } from 'zod';
import { ok, parsePagination } from '../../utils/http.js';
import { compositeOrderService } from './compositeOrder.service.js';

export const shipmentCreateSchema = z.object({
  rolls: z.coerce.number().int().positive('请录入装车匹数'),
  weight: z.coerce.number().positive('请录入装车重量(kg)'),
  shipDate: z.string().trim().max(10).optional().nullable(),
  remark: z.string().trim().max(255).optional().nullable(),
});

export const compositeCreateSchema = z.object({
  customerColorId: z.coerce.number().int().positive('请选择生产单元（客户+色号）'),
  brushingOrderId: z.coerce.number().int().positive().optional().nullable(),
  // 底部：按"客户+色名"从扎染库存出账
  bottomColorName: z.string().trim().min(1, '请选择底部色名').max(128),
  bottomRollsUsed: z.coerce.number().int().positive('请录入本次使用底部匹数'),
  bottomInputWeight: z.coerce.number().positive('请录入底部投入重量(kg)'),
  // 产出
  outputRollCount: z.coerce.number().int().nonnegative().optional(),
  supplier: z.string().trim().max(128).optional().nullable(),
  processType: z.string().trim().max(32).optional().nullable(),
  width: z.coerce.number().positive().optional().nullable(),
  gramWeight: z.coerce.number().positive().optional().nullable(),
  meterCount: z.coerce.number().nonnegative().optional().nullable(),
  outputWeight: z.coerce.number().nonnegative().optional().nullable(),
  unitPrice: z.coerce.number().nonnegative().optional().nullable(),
  materialCost: z.coerce.number().nonnegative().optional().nullable(),
  compositeDate: z.string().trim().max(10).optional().nullable(),
  status: z.coerce.number().int().min(0).max(2).optional(),
  remark: z.string().trim().max(255).optional().nullable(),
  // 显式声明以便拦截「试图手工传加工费/损耗」的请求
  processingFee: z.coerce.number().optional(),
  lossWeight: z.coerce.number().optional(),
  lossRate: z.coerce.number().optional(),
});

export const compositeUpdateSchema = compositeCreateSchema
  .omit({ customerColorId: true, brushingOrderId: true })
  .partial();

export const compositeOrderController = {
  list: async (req, res) => {
    const { page, pageSize, limit, offset } = parsePagination(req.query);
    const result = await compositeOrderService.list({
      keyword: req.query.keyword,
      status: req.query.status,
      customerId: req.query.customerId,
      colorCodeId: req.query.colorCodeId,
      limit, offset, page, pageSize,
    });
    return ok(res, result);
  },

  detail: async (req, res) => ok(res, await compositeOrderService.detail(Number(req.params.id))),

  // ---- 装车（发货）登记 ----
  listShipments: async (req, res) =>
    ok(res, await compositeOrderService.listShipments(Number(req.params.id))),

  addShipment: async (req, res) => {
    const dto = shipmentCreateSchema.parse(req.body);
    return ok(res, await compositeOrderService.addShipment(Number(req.params.id), dto));
  },

  removeShipment: async (req, res) => {
    await compositeOrderService.removeShipment(Number(req.params.id), Number(req.params.shipmentId));
    return ok(res, true);
  },

  /** 成品库存（按生产单元汇总） */
  productStock: async (req, res) => ok(res, await compositeOrderService.productStock()),

  unitInfo: async (req, res) =>
    ok(res, await compositeOrderService.unitInfo(Number(req.params.customerColorId))),

  create: async (req, res) => {
    const dto = compositeCreateSchema.parse(req.body);
    return ok(res, await compositeOrderService.create(dto));
  },

  update: async (req, res) => {
    const dto = compositeUpdateSchema.parse(req.body);
    return ok(res, await compositeOrderService.update(Number(req.params.id), dto));
  },

  remove: async (req, res) => {
    await compositeOrderService.remove(Number(req.params.id));
    return ok(res, true);
  },
};

export default compositeOrderController;
