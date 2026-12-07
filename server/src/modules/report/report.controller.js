import { z } from 'zod';
import { ok } from '../../utils/http.js';
import { reportService } from './report.service.js';

export const reportQuerySchema = z.object({
  groupBy: z.enum(['unit', 'customer', 'color']).optional(),
  customerId: z.string().optional(),
  colorCodeId: z.string().optional(),
  keyword: z.string().optional(),
  hasBrushing: z.enum(['true', 'false']).optional(),
  dateFrom: z.string().optional(),
  dateTo: z.string().optional(),
});

export const reportController = {
  loss: async (req, res) => {
    const q = reportQuerySchema.parse(req.query);
    return ok(res, await reportService.loss(q));
  },
  production: async (req, res) => {
    const q = reportQuerySchema.parse(req.query);
    return ok(res, await reportService.production(q));
  },
};

export default reportController;
