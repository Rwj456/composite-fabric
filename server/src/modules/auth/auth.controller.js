import { z } from 'zod';
import { ok } from '../../utils/http.js';
import { authService } from './auth.service.js';

const loginSchema = z.object({
  username: z.string().trim().min(1, '请输入用户名').max(64),
  password: z.string().min(1, '请输入密码').max(128),
});

const refreshSchema = z.object({
  refreshToken: z.string().min(1).optional(),
});

export const authController = {
  login: async (req, res) => {
    const { username, password } = loginSchema.parse(req.body);
    const data = await authService.login(username, password);
    // 刷新令牌同时下发 httpOnly Cookie（更安全，避免 JS 可读）
    setRefreshCookie(res, data.refreshToken);
    return ok(res, { ...data, refreshToken: undefined, cookieSet: true });
  },

  refresh: async (req, res) => {
    const body = refreshSchema.parse(req.body ?? {});
    const token = req.cookies?.refresh_token || body.refreshToken;
    const data = await authService.refresh(token);
    setRefreshCookie(res, data.refreshToken);
    return ok(res, { ...data, refreshToken: undefined, cookieSet: true });
  },

  logout: async (req, res) => {
    const token = req.cookies?.refresh_token || req.body?.refreshToken;
    await authService.logout(token);
    res.clearCookie('refresh_token', { path: '/api/auth' });
    return ok(res, true);
  },

  me: async (req, res) => ok(res, await authService.me(req.user.id)),
};

function setRefreshCookie(res, token) {
  const isProd = process.env.NODE_ENV === 'production';
  res.cookie('refresh_token', token, {
    httpOnly: true,
    sameSite: 'lax',
    secure: isProd,
    path: '/api/auth',
    maxAge: 7 * 24 * 3600 * 1000,
  });
}

export { loginSchema };
export default authController;
