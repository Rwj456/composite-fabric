import { Router } from 'express';
import { safeRouter } from '../../utils/safeRouter.js';
import { machineController, createSchema, updateSchema } from './machine.controller.js';
import { validate } from '../../middlewares/validate.js';
import { authenticate, requireRole } from '../../middlewares/auth.js';
import { z } from 'zod';

const idParam = z.object({ id: z.coerce.number().int().positive() });

const router = safeRouter();
router.use(authenticate);

router.get('/', machineController.list);
router.get('/options', machineController.options);
router.post('/', requireRole('operator'), validate({ body: createSchema }), machineController.create);
router.put('/:id', requireRole('operator'), validate({ params: idParam, body: updateSchema }), machineController.update);
router.patch('/:id/disable', requireRole('operator'), validate({ params: idParam }), machineController.disable);
router.delete('/:id', requireRole('admin'), validate({ params: idParam }), machineController.remove);

export default router;
