/**
 * Express 应用装配：
 *  请求ID/日志 → 安全头 → CORS（显式来源）→ 解析体 → 限流 → 路由 → 404 → 全局错误处理
 * 控制器不含业务逻辑，服务层不依赖 HTTP 类型。
 */
import express from 'express';
import cors from 'cors';
import helmet from 'helmet';
import rateLimit from 'express-rate-limit';
import cookieParser from 'cookie-parser';
import config from './config/index.js';
import { requestContext } from './middlewares/requestContext.js';
import { errorHandler, notFoundHandler } from './middlewares/errorHandler.js';
import { getDb } from './db/index.js';

import authRoutes from './modules/auth/auth.routes.js';
import customerRoutes from './modules/customer/customer.routes.js';
import supplierRoutes from './modules/supplier/supplier.routes.js';
import supplierTypeRoutes from './modules/supplierType/supplierType.routes.js';
import machineRoutes from './modules/machine/machine.routes.js';
import colorCodeRoutes from './modules/colorCode/colorCode.routes.js';
import customerColorRoutes from './modules/customerColor/customerColor.routes.js';
import greyBatchRoutes from './modules/greyBatch/greyBatch.routes.js';
import allocationRoutes from './modules/allocation/allocation.routes.js';
import dyeingOrderRoutes from './modules/dyeingOrder/dyeingOrder.routes.js';
import tiedyeOrderRoutes from './modules/tiedyeOrder/tiedyeOrder.routes.js';
import brushingOrderRoutes from './modules/brushingOrder/brushingOrder.routes.js';
import compositeOrderRoutes from './modules/compositeOrder/compositeOrder.routes.js';
import finishedSheetRoutes from './modules/finishedSheet/finishedSheet.routes.js';
import dashboardRoutes from './modules/dashboard/dashboard.routes.js';

export function createApp() {
  const app = express();

  // 反向代理场景下正确取客户端 IP（限流依赖）
  app.set('trust proxy', 1);
  app.disable('x-powered-by');

  // 0. 归一化 X-Forwarded-For：IIS/ARR 对 IPv6 会带上端口（如 [::1]:52640），
  //    会导致 express-rate-limit 报 ERR_ERL_INVALID_IP_ADDRESS 且限流键失真。
  app.use((req, _res, next) => {
    const xff = req.headers['x-forwarded-for'];
    if (typeof xff === 'string' && xff) {
      req.headers['x-forwarded-for'] = xff
        .split(',')
        .map((s) => s.trim().replace(/^\[([^\]]+)\]:\d+$/, '$1').replace(/^(\d+\.\d+\.\d+\.\d+):\d+$/, '$1'))
        .join(', ');
    }
    next();
  });

  // 1. 请求上下文（requestId + 访问日志）
  app.use(requestContext);

  // 2. 安全头（生产环境启用 HSTS 等）
  app.use(
    helmet({
      contentSecurityPolicy: false, // 前后端分离，接口服务不需要 CSP
      crossOriginResourcePolicy: { policy: 'cross-origin' },
    })
  );

  // 3. CORS：显式来源白名单，禁止生产使用通配符
  app.use(
    cors({
      origin(origin, cb) {
        if (!origin) return cb(null, true); // 同源/服务端调用
        if (config.corsOrigins.includes(origin)) return cb(null, true);
        return cb(new Error(`CORS 拒绝来源: ${origin}`));
      },
      credentials: true,
      methods: ['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'OPTIONS'],
      allowedHeaders: ['Content-Type', 'Authorization', 'X-Request-Id'],
      exposedHeaders: ['X-Request-Id'],
    })
  );

  // 4. 请求体解析（限制体积，防大包攻击）
  app.use(express.json({ limit: '2mb' }));
  app.use(express.urlencoded({ extended: false, limit: '2mb' }));
  app.use(cookieParser());

  // 5. 全局限流
  app.use(
    rateLimit({
      windowMs: 60 * 1000,
      max: 600,
      standardHeaders: true,
      legacyHeaders: false,
      message: { code: 42900, message: '请求过于频繁，请稍后再试', data: null },
    })
  );

  // 6. 健康检查（不走认证）
  app.get('/health', (req, res) => {
    res.json({ code: 0, message: 'ok', data: { status: 'up', env: config.env, ts: new Date().toISOString() } });
  });
  app.get('/ready', async (req, res) => {
    try {
      await getDb().ping();
      res.json({ code: 0, message: 'ok', data: { status: 'ready', db: config.db.client } });
    } catch (err) {
      res.status(503).json({ code: 50000, message: '数据库不可用', data: null });
    }
  });

  // 7. 业务路由
  app.use('/api/auth', authRoutes);
  app.use('/api/customers', customerRoutes);
  app.use('/api/suppliers', supplierRoutes);
  app.use('/api/supplier-types', supplierTypeRoutes);
  app.use('/api/machines', machineRoutes);
  app.use('/api/color-codes', colorCodeRoutes);
  app.use('/api/customer-colors', customerColorRoutes);
  app.use('/api/grey-batches', greyBatchRoutes);
  app.use('/api/allocations', allocationRoutes);
  app.use('/api/dyeing-orders', dyeingOrderRoutes);
  app.use('/api/tiedye-orders', tiedyeOrderRoutes);
  app.use('/api/brushing-orders', brushingOrderRoutes);
  app.use('/api/composite-orders', compositeOrderRoutes);
  app.use('/api/finished-sheets', finishedSheetRoutes);
  app.use('/api/dashboard', dashboardRoutes);

  // 8. 兜底与错误处理
  app.use(notFoundHandler);
  app.use(errorHandler);

  return app;
}

export default createApp;
