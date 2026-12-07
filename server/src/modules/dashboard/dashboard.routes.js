import { Router } from 'express';
import { safeRouter } from '../../utils/safeRouter.js';
import { ok } from '../../utils/http.js';
import { dashboardService } from './dashboard.service.js';
import { reportController, reportQuerySchema } from '../report/report.controller.js';
import { validate } from '../../middlewares/validate.js';
import { authenticate } from '../../middlewares/auth.js';
import { z } from 'zod';

const router = safeRouter();
router.use(authenticate);

router.get('/summary', async (req, res) => ok(res, await dashboardService.summary()));
router.get('/reports/loss', validate({ query: reportQuerySchema }), reportController.loss);
router.get('/reports/production', validate({ query: reportQuerySchema }), reportController.production);

export default router;
