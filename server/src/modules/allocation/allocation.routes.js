import { Router } from 'express';
import { safeRouter } from '../../utils/safeRouter.js';
import { z } from 'zod';
import { allocationController, allocationCreateSchema, allocationUpdateSchema } from './allocation.controller.js';
import { validate } from '../../middlewares/validate.js';
import { authenticate, requireRole } from '../../middlewares/auth.js';

const idParam = z.object({ id: z.coerce.number().int().positive() });
const listQuery = z.object({
  page: z.string().optional(),
  pageSize: z.string().optional(),
  batchId: z.string().optional(),
  customerColorId: z.string().optional(),
});

const router = safeRouter();
router.use(authenticate);

router.get('/', validate({ query: listQuery }), allocationController.list);
// 通用创建：底部池分配（不挂批次）；面部仍走 /grey-batches/:id/allocations
router.post('/', requireRole('operator'), validate({ body: allocationCreateSchema }), allocationController.create);
// 底部总量池（总匹数/总重量/已分配/剩余）
router.get('/bottom-pool', allocationController.bottomPool);
router.put('/:id', requireRole('operator'), validate({ params: idParam, body: allocationUpdateSchema }), allocationController.update);
router.delete('/:id', requireRole('operator'), validate({ params: idParam }), allocationController.remove);

export default router;
