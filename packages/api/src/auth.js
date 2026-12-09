/**
 * 认证接口。刷新令牌走 httpOnly Cookie，前端不接触其明文。
 */
import { request, tokenStore } from '@composite-fabric/api/http';

export const authApi = {
  async login(username, password) {
    const data = await request.post('/auth/login', { username, password });
    if (data?.accessToken) tokenStore.set(data.accessToken);
    return data; // { accessToken, expiresIn, user }
  },

  async refresh() {
    const data = await request.post('/auth/refresh');
    if (data?.accessToken) tokenStore.set(data.accessToken);
    return data;
  },

  async logout() {
    try {
      await request.post('/auth/logout');
    } finally {
      tokenStore.clear();
    }
  },

  me: () => request.get('/auth/me'),
};

export default authApi;
