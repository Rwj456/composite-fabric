import { Router } from 'express';
import { safeRouter } from '../../utils/safeRouter.js';
import { supplierTypeController, createSchema, updateSchema } from './supplierType.controller.js';
import { validate } from '../../middlewares/validate.js';
import { authenticate, requireRole } from '../../middlewares/auth.js';
import { z } from 'zod';

const idParam = z.object({ id: z.coerce.number().int().positive() });
const listQuery = z.object({ status: z.string().optional() });

const router = safeRouter();
router.use(authenticate);

router.get('/', validate({ query: listQuery }), supplierTypeController.list);
router.post('/', requireRole('operator'), validate({ body: createSchema }), supplierTypeController.create);
router.put('/:id', requireRole('operator'), validate({ params: idParam, body: updateSchema }), supplierTypeController.update);
router.delete('/:id', requireRole('admin'), validate({ params: idParam }), supplierTypeController.remove);

export default router;
