import { fileURLToPath, URL } from 'node:url';
import { defineConfig } from 'vite';
import vue from '@vitejs/plugin-vue';
import { viteSingleFile } from 'vite-plugin-singlefile';

/**
 * 单文件构建配置（用于把整个前端打包成一个自包含的 index.html）。
 *
 * 用途：在没有端口转发/无法访问沙箱端口的场景下，直接把产物发布成公开链接预览。
 * 注意：单文件产物不含 dev proxy，API 基址需由 VITE_API_BASE 指定后端公开地址；
 * 未设置时回退为同源 /api（仅适用于有反向代理的场景）。
 */
export default defineConfig({
  plugins: [vue(), viteSingleFile()],
  resolve: {
    alias: { '@': fileURLToPath(new URL('./src', import.meta.url)) },
  },
  build: {
    outDir: 'dist-single',
    emptyOutDir: true,
    sourcemap: false,
    cssCodeSplit: false,
    assetsInlineLimit: 100000000,
    chunkSizeWarningLimit: 100000000,
    rollupOptions: { output: { inlineDynamicImports: true } },
  },
});
