import { defineConfig, devices } from '@playwright/test';

const LIVE = 'http://localhost:8788/';
const STATIC = 'http://localhost:4173/';
const external = process.env.E2E_BASE_URL; // проверка уже опубликованной версии

export default defineConfig({
  testDir: 'e2e',
  timeout: 30_000,
  fullyParallel: true,
  retries: process.env.CI ? 1 : 0,
  reporter: process.env.CI ? 'github' : 'list',
  use: { locale: 'ru-RU', timezoneId: 'Europe/Moscow', trace: 'retain-on-failure' },
  // Одни и те же сценарии проходят на сервере с PostgreSQL и на чистой статике без API
  projects: [
    { name: 'live-desktop', use: { ...devices['Desktop Chrome'], baseURL: external ?? LIVE } },
    { name: 'live-mobile', use: { ...devices['Pixel 7'], baseURL: external ?? LIVE } },
    ...(external ? [] : [{ name: 'static-desktop', use: { ...devices['Desktop Chrome'], baseURL: STATIC } }]),
  ],
  webServer: external
    ? undefined
    : [
        { command: 'pnpm --filter @bc/api run e2e', url: `${LIVE}api/health`, reuseExistingServer: false, timeout: 60_000 },
        { command: 'pnpm --filter @bc/web exec vite preview --port 4173 --strictPort', url: STATIC, reuseExistingServer: false },
      ],
});
