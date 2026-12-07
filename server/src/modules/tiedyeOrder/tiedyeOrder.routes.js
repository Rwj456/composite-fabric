import { Router } from 'express';
import { safeRouter } from '../../utils/safeRouter.js';
import { z } from 'zod';
import { tiedyeOrderController, tiedyeCreateSchema, tiedyeUpdateSchema } from './tiedyeOrder.controller.js';
import { validate } from '../../middlewares/validate.js';
import { authenticate, requireRole } from '../../middlewares/auth.js';

const idParam = z.object({ id: z.coerce.number().int().positive() });
const listQuery = z.object({
  page: z.string().optional(),
  pageSize: z.string().optional(),
  keyword: z.string().optional(),
  status: z.string().optional(),
  customerId: z.string().optional(),
  colorName: z.string().optional(),
});

const router = safeRouter();
router.use(authenticate);

router.get('/', validate({ query: listQuery }), tiedyeOrderController.list);
// 扎染库存账（按客户+色名：产出/已用/库存）
router.get('/stock', tiedyeOrderController.stock);
// 历史色名（按客户收集，供 allow-create 下拉）
router.get('/color-names', tiedyeOrderController.colorNames);
// 底部色名库存选项（某客户下有可用库存，供复合工单出账配对）
router.get('/bottom-options', tiedyeOrderController.bottomOptions);
router.get('/:id', validate({ params: idParam }), tiedyeOrderController.detail);
router.post('/', requireRole('operator'), validate({ body: tiedyeCreateSchema }), tiedyeOrderController.create);
router.put('/:id', requireRole('operator'), validate({ params: idParam, body: tiedyeUpdateSchema }), tiedyeOrderController.update);
router.delete('/:id', requireRole('admin'), validate({ params: idParam }), tiedyeOrderController.remove);

export default router;
