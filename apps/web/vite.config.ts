import vue from '@vitejs/plugin-vue';
import { defineConfig } from 'vitest/config';

// base: './' — относительные пути: одна и та же сборка работает и на своём сервере (в корне),
// и на GitHub Pages (в подкаталоге /<repo>/).
export default defineConfig({
  base: './',
  plugins: [vue()],
  build: { target: 'es2022', sourcemap: true },
  server: { proxy: { '/api': 'http://127.0.0.1:8787' } },
  preview: { proxy: {} }, // preview = чистая статика, как на GitHub Pages
  test: { include: ['src/**/*.test.ts'], environment: 'happy-dom' },
});
