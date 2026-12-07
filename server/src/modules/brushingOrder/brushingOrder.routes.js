import { Router } from 'express';
import { safeRouter } from '../../utils/safeRouter.js';
import { z } from 'zod';
import { brushingOrderController, brushingCreateSchema, brushingUpdateSchema } from './brushingOrder.controller.js';
import { validate } from '../../middlewares/validate.js';
import { authenticate, requireRole } from '../../middlewares/auth.js';

const idParam = z.object({ id: z.coerce.number().int().positive() });
const listQuery = z.object({
  page: z.string().optional(),
  pageSize: z.string().optional(),
  keyword: z.string().optional(),
  status: z.string().optional(),
  customerId: z.string().optional(),
  colorCodeId: z.string().optional(),
});
const ccParam = z.object({ customerColorId: z.coerce.number().int().positive() });

const router = safeRouter();
router.use(authenticate);

router.get('/', validate({ query: listQuery }), brushingOrderController.list);
// 实时损耗测算（录入面板实时预览，未落库）
router.get('/unit-loss/:customerColorId', validate({ params: ccParam }), brushingOrderController.unitLoss);
router.get('/:id', validate({ params: idParam }), brushingOrderController.detail);
router.post('/', requireRole('operator'), validate({ body: brushingCreateSchema }), brushingOrderController.create);
router.put('/:id', requireRole('operator'), validate({ params: idParam, body: brushingUpdateSchema }), brushingOrderController.update);
router.delete('/:id', requireRole('admin'), validate({ params: idParam }), brushingOrderController.remove);

export default router;
