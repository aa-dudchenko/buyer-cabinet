/**
 * Собранный сервер на чистой базе — для Playwright и ручных проверок. Порт — из PORT, база на каждый порт своя.
 * Доверие к X-Forwarded-For включено только здесь: так сценарии изображают разных посетителей.
 */
import { appUrl, createMigratedDatabase } from './databases';

const port = process.env.E2E_PORT ?? '8788';
const database = `bc_e2e_${port}`;
await createMigratedDatabase(database);

Object.assign(process.env, {
  DATABASE_URL: appUrl(database),
  PORT: port,
  HOST: '127.0.0.1',
  PUBLIC_ORIGIN: `http://localhost:${port}`,
  TRUSTED_PROXIES: '127.0.0.1,::1',
  LOG_LEVEL: 'warn',
});
const main = '../../dist/main.js';
await import(main);
