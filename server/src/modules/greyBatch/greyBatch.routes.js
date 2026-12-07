import { Router } from 'express';
import { safeRouter } from '../../utils/safeRouter.js';
import { z } from 'zod';
import { greyBatchController, createSchema, updateSchema } from './greyBatch.controller.js';
import { validate } from '../../middlewares/validate.js';
import { authenticate, requireRole } from '../../middlewares/auth.js';
import { allocationController } from '../allocation/allocation.controller.js';
import { allocationCreateSchema } from '../allocation/allocation.controller.js';

const idParam = z.object({ id: z.coerce.number().int().positive() });
const listQuery = z.object({
  page: z.string().optional(),
  pageSize: z.string().optional(),
  keyword: z.string().optional(),
  supplier: z.string().optional(),
  component: z.string().optional(),
  status: z.string().optional(),
  dateFrom: z.string().optional(),
  dateTo: z.string().optional(),
  machineId: z.string().optional(),
});

const inventoryQuery = z.object({
  keyword: z.string().optional(),
  supplier: z.string().optional(),
  component: z.string().optional(),
  dateFrom: z.string().optional(),
  dateTo: z.string().optional(),
  machineId: z.string().optional(),
});

const router = safeRouter();
router.use(authenticate);

router.get('/', validate({ query: listQuery }), greyBatchController.list);
router.get('/inventory', validate({ query: inventoryQuery }), greyBatchController.inventory);
router.get('/suppliers', greyBatchController.suppliers);
router.get('/:id', validate({ params: idParam }), greyBatchController.detail);
router.post('/', requireRole('operator'), validate({ body: createSchema }), greyBatchController.create);
router.put('/:id', requireRole('operator'), validate({ params: idParam, body: updateSchema }), greyBatchController.update);
router.delete('/:id', requireRole('admin'), validate({ params: idParam }), greyBatchController.remove);

// 嵌套：某批次下的分配明细
router.get('/:id/allocations', validate({ params: idParam }), allocationController.listByBatch);
router.post(
  '/:id/allocations',
  requireRole('operator'),
  validate({ params: idParam, body: allocationCreateSchema }),
  allocationController.create
);

export default router;
