import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import { defineConfig } from 'vitest/config';
import react from '@vitejs/plugin-react';

// 单一版本来源：仓库根目录 VERSION 文件（与后端程序集信息版本、安装包版本保持同步）。
const appVersion = readFileSync(path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../VERSION'), 'utf8').trim();

export default defineConfig({
  plugins: [react()],
  define: {
    __APP_VERSION__: JSON.stringify(appVersion),
  },
  server: {
    port: 5173,
    strictPort: true,
    proxy: {
      '/api': {
        target: 'http://localhost:5080',
        changeOrigin: true,
      },
    },
  },
  test: {
    environment: 'jsdom',
    setupFiles: './src/test/setup.ts',
    css: false,
  },
  build: {
    outDir: 'dist',
    sourcemap: false,
  },
});
