import { Router } from 'express';
import { safeRouter } from '../../utils/safeRouter.js';
import { z } from 'zod';
import {
  compositeOrderController, compositeCreateSchema, compositeUpdateSchema, shipmentCreateSchema,
} from './compositeOrder.controller.js';
import { validate } from '../../middlewares/validate.js';
import { authenticate, requireRole } from '../../middlewares/auth.js';

const idParam = z.object({ id: z.coerce.number().int().positive() });
const shipmentIdParam = z.object({ shipmentId: z.coerce.number().int().positive() });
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

router.get('/', validate({ query: listQuery }), compositeOrderController.list);
// 成品库存（按生产单元汇总：复合产出 − 已装车 = 库存）
router.get('/product-stock', compositeOrderController.productStock);
// 装车（发货）登记
router.get('/:id/shipments', validate({ params: idParam }), compositeOrderController.listShipments);
router.post('/:id/shipments', requireRole('operator'), validate({ params: idParam, body: shipmentCreateSchema }), compositeOrderController.addShipment);
router.delete('/:id/shipments/:shipmentId', requireRole('operator'), validate({ params: idParam.merge(shipmentIdParam) }), compositeOrderController.removeShipment);
// 复合基数据（投入 = 摇绒后重量，录入面板只读展示，未落库）
router.get('/unit-info/:customerColorId', validate({ params: ccParam }), compositeOrderController.unitInfo);
router.get('/:id', validate({ params: idParam }), compositeOrderController.detail);
router.post('/', requireRole('operator'), validate({ body: compositeCreateSchema }), compositeOrderController.create);
router.put('/:id', requireRole('operator'), validate({ params: idParam, body: compositeUpdateSchema }), compositeOrderController.update);
router.delete('/:id', requireRole('admin'), validate({ params: idParam }), compositeOrderController.remove);

export default router;
