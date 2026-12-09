/**
 * 认证状态。
 * - 访问令牌仅存内存（http.js 的 tokenStore），刷新令牌在 httpOnly Cookie
 * - 应用启动时用 refresh 静默续期，实现刷新页面不掉登录
 */
import { defineStore } from 'pinia';
import { ref, computed } from 'vue';
import { authApi } from '@composite-fabric/api';
import { tokenStore, setUnauthorizedHandler } from '@composite-fabric/api/http';

export const useAuthStore = defineStore('auth', () => {
  const user = ref(null);
  const ready = ref(false);      // 首次会话恢复是否完成
  const loading = ref(false);

  const isLoggedIn = computed(() => Boolean(user.value));
  const role = computed(() => user.value?.role || '');
  /** 写操作权限：admin / operator */
  const canWrite = computed(() => ['admin', 'operator'].includes(role.value));
  /** 危险操作（如物理删除）：仅 admin */
  const isAdmin = computed(() => role.value === 'admin');

  async function login(username, password) {
    loading.value = true;
    try {
      const data = await authApi.login(username, password);
      user.value = data.user;
      return data.user;
    } finally {
      loading.value = false;
    }
  }

  /** 会话恢复：Cookie 里的刷新令牌 → 新访问令牌 + 用户信息（并发去重） */
  let restorePromise = null;
  async function restore() {
    if (restorePromise) return restorePromise;
    restorePromise = (async () => {
      try {
        const data = await authApi.refresh();
        tokenStore.set(data.accessToken);
        user.value = data.user || (await authApi.me());
      } catch {
        user.value = null;
        tokenStore.clear();
      } finally {
        ready.value = true;
      }
    })();
    return restorePromise;
  }

  /** 退出：服务端吊销失败不阻断本地清理（finally 保证状态一致） */
  async function logout() {
    try {
      await authApi.logout();
    } catch {
      // 网络失败时忽略：本地会话仍须清除，避免卡死在已登录态
    } finally {
      user.value = null;
      tokenStore.clear();
      restorePromise = null; // 下次登录后可重新恢复会话
    }
  }

  /** 强制清理（401 无法刷新时由 http 层回调触发；跳转由 main.js 注册的处理者负责） */
  function clearSession() {
    tokenStore.clear();
    user.value = null;
    restorePromise = null;
  }

  return { user, ready, loading, isLoggedIn, role, canWrite, isAdmin, login, restore, logout, clearSession };
});
