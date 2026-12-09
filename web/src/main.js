import { createApp } from 'vue';
import { createPinia } from 'pinia';
import ElementPlus from 'element-plus';
import zhCn from 'element-plus/es/locale/lang/zh-cn';
import * as ElIcons from '@element-plus/icons-vue';
import { ElMessage } from 'element-plus';

import 'element-plus/dist/index.css';
import '@/styles/design-tokens.css';
import '@/styles/global.css';

import App from './App.vue';
import router from './router/index.js';
import { setErrorNotifier, setUnauthorizedHandler } from '@composite-fabric/api/http';
import { useAuthStore } from '@/stores/auth.js';

const app = createApp(App);

app.use(createPinia());
app.use(router);
app.use(ElementPlus, { locale: zhCn });

// 注册全部 Element Plus 图标为全局组件（模板内可直接用 <el-icon><Search /></el-icon>）
for (const [name, comp] of Object.entries(ElIcons)) {
  app.component(name, comp);
}

// 把全局错误提示接到 Element Plus，避免各页面重复弹窗
setErrorNotifier((msg) => ElMessage({ message: msg, type: 'error', duration: 3200, showClose: true }));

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
