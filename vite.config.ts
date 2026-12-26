import { defineConfig } from 'vitest/config';
import vue from '@vitejs/plugin-vue';

// base: './' — относительные пути к ассетам. Сборка открывается с любого
// подкаталога (GitHub Pages /<repo>/, любой статический хостинг) без пересборки.
export default defineConfig({
  base: './',
  plugins: [vue()],
  build: { target: 'es2022', sourcemap: true },
  test: {
    include: ['src/**/*.test.ts'],
    environment: 'node',
  },
});
