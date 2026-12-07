import { Router } from 'express';
import { safeRouter } from '../../utils/safeRouter.js';
import { z } from 'zod';
import { dyeingOrderController, dyeingCreateSchema, dyeingUpdateSchema } from './dyeingOrder.controller.js';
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

const router = safeRouter();
router.use(authenticate);

router.get('/', validate({ query: listQuery }), dyeingOrderController.list);
router.get('/:id', validate({ params: idParam }), dyeingOrderController.detail);
router.post('/', requireRole('operator'), validate({ body: dyeingCreateSchema }), dyeingOrderController.create);
router.put('/:id', requireRole('operator'), validate({ params: idParam, body: dyeingUpdateSchema }), dyeingOrderController.update);
router.delete('/:id', requireRole('admin'), validate({ params: idParam }), dyeingOrderController.remove);

export default router;
