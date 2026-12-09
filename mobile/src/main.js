import { createApp } from 'vue';
import { createPinia } from 'pinia';

// Vant 组件与样式（显式全量引入，避免 resolver 静默失效）
import Vant, { showToast } from 'vant';
import 'vant/lib/index.css';

import App from './App.vue';
import router from './router/index.js';
import { setErrorNotifier, setUnauthorizedHandler } from '@composite-fabric/api/http';
import { useAuthStore } from '@/stores/auth.js';
import './styles/global.css';

const app = createApp(App);

app.use(createPinia());
app.use(router);
app.use(Vant);

// 全局错误提示 → Vant Toast
setErrorNotifier((msg) => showToast({ type: 'fail', message: msg, duration: 3000 }));

// 401 且刷新失败：清会话并跳转登录页（携带原路径便于登录后回跳）
setUnauthorizedHandler(() => {
  const auth = useAuthStore();
  auth.clearSession();
  const current = router.currentRoute.value;
  if (current.name !== 'login') {
    router.replace({ name: 'login', query: current.fullPath !== '/' ? { redirect: current.fullPath } : {} });
  }
});

app.mount('#app');