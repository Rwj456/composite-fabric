import { Router } from 'express';
import { safeRouter } from '../../utils/safeRouter.js';
import rateLimit from 'express-rate-limit';
import { authController, loginSchema } from './auth.controller.js';
import { validate } from '../../middlewares/validate.js';
import { authenticate } from '../../middlewares/auth.js';

// 登录限流：防暴力破解
const loginLimiter = rateLimit({
  windowMs: 10 * 60 * 1000,
  max: 20,
  standardHeaders: true,
  legacyHeaders: false,
  message: { code: 42900, message: '登录尝试过于频繁，请稍后再试', data: null },
});

const router = safeRouter();

router.post('/login', loginLimiter, validate({ body: loginSchema }), authController.login);
router.post('/refresh', authController.refresh);
router.post('/logout', authController.logout);
router.get('/me', authenticate, authController.me);

export default router;
