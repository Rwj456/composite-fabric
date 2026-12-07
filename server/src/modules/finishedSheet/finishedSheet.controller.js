/**
 * 成品细码单控制器。
 * 校验要点：
 *  - 嵌套 body：shipGroups[] + sections[].rolls[]，roll.shipGroupId 允许临时 id（字符串/数字）
 *  - 米/公斤可空（空行容忍，由前端查错提示）；isVoid 布尔
 *  - PUT 为整单覆盖，body 与 POST 同构
 */
import { z } from 'zod';
import { ok, parsePagination } from '../../utils/http.js';
import { finishedSheetService } from './finishedSheet.service.js';

const rollSchema = z.object({
  // 卷号允许暂空（缺格行由前端查错提示，保存不拦截）；仅限长度
  rollNo: z.string().trim().max(32, '卷号过长').optional().default(''),
  meters: z.coerce.number().min(0).max(999999).nullable().optional(),
  kilograms: z.coerce.number().min(0).max(999999).nullable().optional(),
  isVoid: z.coerce.boolean().optional().default(false),
  shipGroupId: z.union([z.string(), z.number()]).nullable().optional(),
});

const shipGroupSchema = z.object({
  id: z.union([z.string(), z.number()]).optional(),
  name: z.string().trim().min(1, '发货组名不能为空').max(64, '发货组名过长'),
  customerId: z.coerce.number().int().positive().nullable().optional(),
  remark: z.string().trim().max(255).nullable().optional(),
});

const sectionSchema = z.object({
  name: z.string().trim().min(1, '品类名不能为空').max(64, '品类名过长'),
  sectionDate: z.string().trim().max(32).nullable().optional(),
  rolls: z.array(rollSchema).max(2000, '单栏段最多 2000 行'),
});

const bodySchema = z.object({
  title: z.string().trim().min(1, '标题不能为空').max(128, '标题过长'),
  sheetDate: z.string().trim().min(1, '单据日期不能为空').max(32),
  note: z.string().max(1000).nullable().optional(),
  density: z.coerce.number().min(0.001).max(100).optional().default(1.02),
  customerColorId: z.coerce.number().int().positive().nullable().optional(),
  shipGroups: z.array(shipGroupSchema).max(50, '发货组最多 50 个').optional().default([]),
  sections: z.array(sectionSchema).min(1, '至少一个栏段'),
});

const idParam = z.object({ id: z.coerce.number().int().positive() });
const listQuery = z.object({
  page: z.string().optional(),
  pageSize: z.string().optional(),
  keyword: z.string().optional(),
  dateFrom: z.string().optional(),
  dateTo: z.string().optional(),
  customerId: z.string().optional(),
});

export const finishedSheetController = {
  list: async (req, res) => {
    const { page, pageSize, limit, offset } = parsePagination(req.query);
    const result = await finishedSheetService.list({
      keyword: req.query.keyword,
      dateFrom: req.query.dateFrom,
      dateTo: req.query.dateTo,
      customerId: req.query.customerId,
      limit, offset, page, pageSize,
    });
    return ok(res, result);
  },

  detail: async (req, res) => ok(res, await finishedSheetService.detail(Number(req.params.id))),

  create: async (req, res) => {
    const dto = bodySchema.parse(req.body);
    return ok(res, await finishedSheetService.create(dto, req.user?.username ?? null));
  },

  update: async (req, res) => {
    const dto = bodySchema.parse(req.body);
    return ok(res, await finishedSheetService.update(Number(req.params.id), dto));
  },

  copy: async (req, res) =>
    ok(res, await finishedSheetService.copy(Number(req.params.id), req.user?.username ?? null)),

  remove: async (req, res) => {
    await finishedSheetService.remove(Number(req.params.id));
    return ok(res, true);
  },
};

export { bodySchema, rollSchema, shipGroupSchema, sectionSchema };
export default finishedSheetController;
