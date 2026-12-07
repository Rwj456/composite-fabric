import { z } from 'zod';
import { ok, parsePagination } from '../../utils/http.js';
import { tiedyeOrderService } from './tiedyeOrder.service.js';

export const tiedyeCreateSchema = z.object({
  customerId: z.coerce.number().int().positive('请选择客户'),
  colorName: z.string().trim().min(1, '请输入色名').max(128),
  // 投入：本次送染匹数必填；投入重量由系统按池平均单匹重自动推算（不接收录入）
  inputRollCount: z.coerce.number().int().positive('请录入投入匹数'),
  supplier: z.string().trim().max(128).optional().nullable(),
  width: z.coerce.number().positive().optional().nullable(),
  gramWeight: z.coerce.number().positive().optional().nullable(),
  // 产出（扎染后）：匹数 + 重量
  outputRollCount: z.coerce.number().int().nonnegative().optional(),
  outputWeight: z.coerce.number().nonnegative().optional().nullable(),
  unitPrice: z.coerce.number().nonnegative().optional().nullable(),
  tieDyeDate: z.string().trim().max(10).optional().nullable(),
  status: z.coerce.number().int().min(0).max(2).optional(),
  remark: z.string().trim().max(255).optional().nullable(),
  // 显式声明以便拦截「试图手工传加工费/损耗」的请求
  processingFee: z.coerce.number().optional(),
  lossWeight: z.coerce.number().optional(),
  lossRate: z.coerce.number().optional(),
});

export const tiedyeUpdateSchema = tiedyeCreateSchema
  .omit({ customerId: true, colorName: true })
  .partial();

const colorNamesQuery = z.object({
  customerId: z.coerce.number().int().positive(),
});

const stockQuery = z.object({
  customerId: z.coerce.number().int().positive().optional(),
});

export const tiedyeOrderController = {
  list: async (req, res) => {
    const { page, pageSize, limit, offset } = parsePagination(req.query);
    const result = await tiedyeOrderService.list({
      keyword: req.query.keyword,
      status: req.query.status,
      customerId: req.query.customerId,
      colorName: req.query.colorName,
      limit, offset, page, pageSize,
    });
    return ok(res, result);
  },

  detail: async (req, res) => ok(res, await tiedyeOrderService.detail(Number(req.params.id))),

  /** 扎染库存账（按客户+色名：产出/已用/库存） */
  stock: async (req, res) => {
    const q = stockQuery.parse(req.query);
    return ok(res, await tiedyeOrderService.stock(q.customerId));
  },

  /** 历史色名（按客户收集，供 allow-create 下拉） */
  colorNames: async (req, res) => {
    const q = colorNamesQuery.parse(req.query);
    return ok(res, await tiedyeOrderService.colorNames(q.customerId));
  },

  /** 底部色名库存选项（某客户下有可用库存，供复合工单出账配对） */
  bottomOptions: async (req, res) => {
    const q = colorNamesQuery.parse(req.query);
    return ok(res, await tiedyeOrderService.bottomOptions(q.customerId));
  },

  create: async (req, res) => {
    const dto = tiedyeCreateSchema.parse(req.body);
    return ok(res, await tiedyeOrderService.create(dto));
  },

  update: async (req, res) => {
    const dto = tiedyeUpdateSchema.parse(req.body);
    return ok(res, await tiedyeOrderService.update(Number(req.params.id), dto));
  },

  remove: async (req, res) => {
    await tiedyeOrderService.remove(Number(req.params.id));
    return ok(res, true);
  },
};

export default tiedyeOrderController;
