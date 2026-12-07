import { safeRouter } from '../../utils/safeRouter.js';
import { z } from 'zod';
import {
  finishedSheetController,
  bodySchema,
} from './finishedSheet.controller.js';
import { validate } from '../../middlewares/validate.js';
import { authenticate, requireRole } from '../../middlewares/auth.js';

const idParam = z.object({ id: z.coerce.number().int().positive() });
const listQuery = z.object({
  page: z.string().optional(),
  pageSize: z.string().optional(),
  keyword: z.string().optional(),
  dateFrom: z.string().optional(),
  dateTo: z.string().optional(),
  customerId: z.string().optional(),
});

const router = safeRouter();
router.use(authenticate);

router.get('/', validate({ query: listQuery }), finishedSheetController.list);
router.get('/:id', validate({ params: idParam }), finishedSheetController.detail);
router.post('/', requireRole('operator'), validate({ body: bodySchema }), finishedSheetController.create);
router.put('/:id', requireRole('operator'), validate({ params: idParam, body: bodySchema }), finishedSheetController.update);
router.post('/:id/copy', requireRole('operator'), validate({ params: idParam }), finishedSheetController.copy);
router.delete('/:id', requireRole('admin'), validate({ params: idParam }), finishedSheetController.remove);

export default router;
