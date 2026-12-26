import { cloudflareTest, readD1Migrations } from '@cloudflare/vitest-plugin';
import { defineConfig } from 'vitest/config';

// Тесты идут в настоящем workerd с настоящей (локальной) D1, а не на моках
export default defineConfig(async () => ({
  plugins: [
    cloudflareTest({
      main: './src/index.ts',
      miniflare: { compatibilityDate: '2026-08-01', d1Databases: ['DB'] },
    }),
  ],
  test: {
    include: ['test/**/*.test.ts'],
    provide: { migrations: await readD1Migrations('./migrations') },
  },
}));
