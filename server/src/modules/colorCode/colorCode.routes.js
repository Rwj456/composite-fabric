import { Router } from 'express';
import { safeRouter } from '../../utils/safeRouter.js';
import { z } from 'zod';
import { colorCodeController, createSchema, updateSchema, importSchema } from './colorCode.controller.js';
import { validate } from '../../middlewares/validate.js';
import { authenticate, requireRole } from '../../middlewares/auth.js';

const idParam = z.object({ id: z.coerce.number().int().positive() });
const listQuery = z.object({
  page: z.string().optional(),
  pageSize: z.string().optional(),
  keyword: z.string().optional(),
  category: z.string().optional(),
  status: z.string().optional(),
  customerId: z.string().optional(),
});

const router = safeRouter();
router.use(authenticate);

router.get('/', validate({ query: listQuery }), colorCodeController.list);
router.get('/options', colorCodeController.options);
router.get('/categories', colorCodeController.categories);
router.get('/:id', validate({ params: idParam }), colorCodeController.detail);
router.post('/', requireRole('operator'), validate({ body: createSchema }), colorCodeController.create);
router.post('/import', requireRole('operator'), validate({ body: importSchema }), colorCodeController.import);
router.put('/:id', requireRole('operator'), validate({ params: idParam, body: updateSchema }), colorCodeController.update);
router.delete('/:id', requireRole('admin'), validate({ params: idParam }), colorCodeController.remove);

export default router;
