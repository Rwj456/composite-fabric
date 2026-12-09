import { fileURLToPath, URL } from 'node:url';
import { defineConfig, loadEnv } from 'vite';
import vue from '@vitejs/plugin-vue';

/**
 * Vite 配置 — H5 移动端。
 * - Vant 组件显式导入（所有页面从 'vant' 导入组件，样式统一在 main.js 引入）
 * - 开发环境通过 /api 代理到后端，避免 CORS 与 Cookie 跨域
 * - 共享 API 包（@composite-fabric/api）为源码发布，含 import.meta.env，需经 Vite 转换
 */
export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, process.cwd(), '');
  const target = env.VITE_PROXY_TARGET || 'http://localhost:3000';

  return {
    plugins: [vue()],
    resolve: {
      alias: {
        '@': fileURLToPath(new URL('./src', import.meta.url)),
      },
    },
    // 共享包为未编译源码，加入预构建转换管线（否则 import.meta.env 在 dev 下不被替换）
    optimizeDeps: {
      include: ['@composite-fabric/api', '@composite-fabric/api/http'],
    },
    server: {
      host: '0.0.0.0',
      port: 5174,
      allowedHosts: true,
      proxy: {
        '/api': {
          target,
          changeOrigin: true,
          cookieDomainRewrite: 'localhost',
        },
      },
    },
    build: {
      outDir: 'dist',
      sourcemap: false,
    },
  };
});