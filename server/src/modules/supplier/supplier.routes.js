import { Router } from 'express';
import { safeRouter } from '../../utils/safeRouter.js';
import { supplierController } from './supplier.controller.js';
import { validate } from '../../middlewares/validate.js';
import { authenticate, requireRole } from '../../middlewares/auth.js';
import { createSchema, updateSchema } from './supplier.controller.js';
import { z } from 'zod';

const idParam = z.object({ id: z.coerce.number().int().positive() });
const listQuery = z.object({
  page: z.string().optional(),
  pageSize: z.string().optional(),
  keyword: z.string().optional(),
  status: z.string().optional(),
  typeId: z.string().optional(),
});

const optionsQuery = z.object({
  code: z.string().trim().max(32).optional(),
});

const router = safeRouter();
router.use(authenticate);

router.get('/', validate({ query: listQuery }), supplierController.list);
router.get('/options', validate({ query: optionsQuery }), supplierController.options);
router.get('/:id', validate({ params: idParam }), supplierController.detail);
router.post('/', requireRole('operator'), validate({ body: createSchema }), supplierController.create);
router.put('/:id', requireRole('operator'), validate({ params: idParam, body: updateSchema }), supplierController.update);
router.patch('/:id/disable', requireRole('operator'), validate({ params: idParam }), supplierController.disable);
router.delete('/:id', requireRole('admin'), validate({ params: idParam }), supplierController.remove);

export default router;
