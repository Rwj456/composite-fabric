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
import { setErrorNotifier } from '@/api/http.js';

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

app.mount('#app');
