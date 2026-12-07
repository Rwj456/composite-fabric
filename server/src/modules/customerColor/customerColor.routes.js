import { Router } from 'express';
import { safeRouter } from '../../utils/safeRouter.js';
import { z } from 'zod';
import {
  customerColorController,
  createSchema, batchSchema, updateSchema,
} from './customerColor.controller.js';
import { validate } from '../../middlewares/validate.js';
import { authenticate, requireRole } from '../../middlewares/auth.js';

const idParam = z.object({ id: z.coerce.number().int().positive() });
const listQuery = z.object({
  page: z.string().optional(),
  pageSize: z.string().optional(),
  customerId: z.string().optional(),
  colorCodeId: z.string().optional(),
  status: z.string().optional(),
  keyword: z.string().optional(),
});

const router = safeRouter();
router.use(authenticate);

router.get('/', validate({ query: listQuery }), customerColorController.list);
router.get('/selector', customerColorController.selector);
router.get('/matrix', customerColorController.matrix);
router.get('/:id', validate({ params: idParam }), customerColorController.detail);
router.post('/', requireRole('operator'), validate({ body: createSchema }), customerColorController.create);
router.post('/batch', requireRole('operator'), validate({ body: batchSchema }), customerColorController.batchCreate);
router.put('/:id', requireRole('operator'), validate({ params: idParam, body: updateSchema }), customerColorController.update);
router.delete('/:id', requireRole('admin'), validate({ params: idParam }), customerColorController.remove);

export default router;
