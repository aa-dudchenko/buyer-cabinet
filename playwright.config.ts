import { defineConfig, devices } from '@playwright/test';

const PORT = 4173;

export default defineConfig({
  testDir: 'e2e',
  timeout: 30_000,
  retries: process.env.CI ? 1 : 0,
  reporter: process.env.CI ? 'github' : 'list',
  use: {
    baseURL: process.env.E2E_BASE_URL ?? `http://localhost:${PORT}/`,
    locale: 'ru-RU',
    timezoneId: 'Europe/Moscow',
    // локально можно указать уже установленный Chromium: CHROME_EXE=/path/to/chrome
    launchOptions: process.env.CHROME_EXE ? { executablePath: process.env.CHROME_EXE } : {},
  },
  projects: [
    { name: 'desktop', use: { ...devices['Desktop Chrome'] } },
    { name: 'mobile', use: { ...devices['Pixel 7'] } },
  ],
  // Без E2E_BASE_URL тестируем собранную версию (dist) — ровно то, что уходит на хостинг
  webServer: process.env.E2E_BASE_URL
    ? undefined
    : { command: `npx vite preview --port ${PORT} --strictPort`, port: PORT, reuseExistingServer: !process.env.CI },
});
