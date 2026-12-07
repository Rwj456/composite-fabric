import { z } from 'zod';
import { ok, parsePagination } from '../../utils/http.js';
import { allocationService } from './allocation.service.js';
import { allocationRepository } from './allocation.repository.js';

export const allocationCreateSchema = z
  .object({
    component: z.enum(['face', 'bottom']).default('face'),
    // 面部：生产单元（客户+色号）
    customerColorId: z.coerce.number().int().positive().optional(),
    // 底部：客户 + 色名（自由输入）
    customerId: z.coerce.number().int().positive().optional(),
    bottomColorName: z.string().trim().min(1, '请输入色名').max(128).optional(),
    rollCount: z.coerce.number().int().positive('分配匹数必须为正整数'),
    operator: z.string().trim().max(64).optional().nullable(),
  })
  .superRefine((v, ctx) => {
    if (v.component === 'face' && !v.customerColorId) {
      ctx.addIssue({ code: 'custom', path: ['customerColorId'], message: '请选择生产单元（客户+色号）' });
    }
    if (v.component === 'bottom') {
      if (!v.customerId) ctx.addIssue({ code: 'custom', path: ['customerId'], message: '请选择客户' });
      if (!v.bottomColorName) ctx.addIssue({ code: 'custom', path: ['bottomColorName'], message: '请输入色名' });
    }
  });

export const allocationUpdateSchema = z.object({
  rollCount: z.coerce.number().int().positive().optional(),
  operator: z.string().trim().max(64).optional().nullable(),
});

export const allocationController = {
  listByBatch: async (req, res) => {
    const data = await allocationService.listByBatch(Number(req.params.id));
    return ok(res, data);
  },

  list: async (req, res) => {
    const { page, pageSize, limit, offset } = parsePagination(req.query);
    const result = await allocationService.list({
      batchId: req.query.batchId,
      customerColorId: req.query.customerColorId,
      limit, offset, page, pageSize,
    });
    return ok(res, result);
  },

  /** 底部总量池（总匹数/总重量/已分配/剩余） */
  bottomPool: async (req, res) => ok(res, await allocationRepository.bottomPool()),

  create: async (req, res) => {
    const dto = allocationCreateSchema.parse(req.body);
    // 面部：挂具体批次（/grey-batches/:id/allocations）；底部：池分配（/allocations，无批次）
    const batchId = req.params.id ? Number(req.params.id) : null;
    const data = await allocationService.allocate(batchId, dto);
    return ok(res, data);
  },

  update: async (req, res) => {
    const dto = allocationUpdateSchema.parse(req.body);
    return ok(res, await allocationService.update(Number(req.params.id), dto));
  },

  remove: async (req, res) => {
    await allocationService.remove(Number(req.params.id));
    return ok(res, true);
  },
};

export default allocationController;
