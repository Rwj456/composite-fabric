import { fileURLToPath, URL } from 'node:url';
import { defineConfig, loadEnv } from 'vite';
import vue from '@vitejs/plugin-vue';

/**
 * Vite 配置。
 * - 令牌与主题依赖 Element Plus 变量覆盖，故不启用按需分包（体积换一致性）。
 * - 开发环境通过 /api 代理到后端，避免本地 CORS 与 Cookie 跨域问题。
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
    server: {
      host: '0.0.0.0',
      port: 5173,
      // 允许沙箱预览面板等外部域名通过 Host 校验（默认仅放行 localhost）
      allowedHosts: true,
      proxy: {
        '/api': {
          target,
          changeOrigin: true,
          // 刷新令牌走 httpOnly Cookie，代理必须放行 Cookie
          cookieDomainRewrite: 'localhost',
        },
      },
    },
    build: {
      outDir: 'dist',
      sourcemap: false,
      chunkSizeWarningLimit: 1500,
    },
  };
});
