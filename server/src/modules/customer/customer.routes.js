import { Router } from 'express';
import { safeRouter } from '../../utils/safeRouter.js';
import { customerController } from './customer.controller.js';
import { validate } from '../../middlewares/validate.js';
import { authenticate, requireRole } from '../../middlewares/auth.js';
import { createSchema, updateSchema } from './customer.controller.js';
import { z } from 'zod';

const idParam = z.object({ id: z.coerce.number().int().positive() });
const listQuery = z.object({
  page: z.string().optional(),
  pageSize: z.string().optional(),
  keyword: z.string().optional(),
  status: z.string().optional(),
});

const router = safeRouter();
router.use(authenticate);

router.get('/', validate({ query: listQuery }), customerController.list);
router.get('/options', customerController.options);
router.get('/:id', validate({ params: idParam }), customerController.detail);
router.post('/', requireRole('operator'), validate({ body: createSchema }), customerController.create);
router.put('/:id', requireRole('operator'), validate({ params: idParam, body: updateSchema }), customerController.update);
router.patch('/:id/disable', requireRole('operator'), validate({ params: idParam }), customerController.disable);
router.delete('/:id', requireRole('admin'), validate({ params: idParam }), customerController.remove);

export default router;
