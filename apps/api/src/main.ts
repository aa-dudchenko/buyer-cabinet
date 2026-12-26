import { existsSync } from 'node:fs';
import { join } from 'node:path';
import pino from 'pino';
import { buildApp } from './app';
import { ConfigError, loadConfig, type Config } from './config';
import { createOrderService } from './modules/orders/application/orderService';
import { createInvoiceFiles } from './modules/orders/infrastructure/invoiceFiles';
import { createPgOrderStore } from './modules/orders/infrastructure/pgOrderStore';
import { deleteExpiredSessions, runPeriodically } from './modules/sessions/cleanup';
import { openDatabase } from './platform/db/database';
import { translateDbErrors } from './platform/db/errors';
import { createMemoryRateLimiter } from './platform/http/rateLimit';
import { loggerOptions } from './platform/logger';

/** Дольше этого остановку не ждём: оркестратор всё равно пришлёт SIGKILL (в Docker — через 10 с). */
const SHUTDOWN_TIMEOUT_MS = 9000;

async function start(config: Config) {
  const logger = pino(loggerOptions(config.logLevel));
  const db = openDatabase({
    connectionString: config.databaseUrl,
    maxConnections: config.dbMaxConnections,
    onConnectionError: (err) => logger.warn({ err }, 'database connection lost'),
  });

  const hasWeb = existsSync(join(config.webRoot, 'index.html'));
  if (!hasWeb) logger.warn('web build not found: serving API only, invoice PDF is unavailable');

  const app = await buildApp({
    orders: createOrderService({
      store: createPgOrderStore(db),
      invoiceFiles: createInvoiceFiles(config.webRoot),
      clock: () => new Date(),
      sessionTtlMs: config.sessionTtlMs,
      maxLiveSessions: config.maxLiveSessions,
    }),
    // запрос к таблице, а не SELECT 1: заметит и непримененные миграции, и нехватку прав
    checkReady: () => translateDbErrors(async () => void (await db.selectFrom('sessions').select('id').limit(1).execute())),
    // в минуту на посетителя
    limiters: { read: createMemoryRateLimiter(120), write: createMemoryRateLimiter(40), newSession: createMemoryRateLimiter(10) },
    sessionTtlMs: config.sessionTtlMs,
    publicOrigin: config.publicOrigin,
    trustedProxies: config.trustedProxies,
    webRoot: hasWeb ? config.webRoot : null,
    logger: loggerOptions(config.logLevel),
  });

  const cleanup = runPeriodically(async (signal) => {
    try {
      const deleted = await deleteExpiredSessions(db, new Date(), signal);
      logger.info({ deleted }, 'expired sessions deleted');
    } catch (err) {
      logger.error({ err }, 'cleanup failed'); // следующая попытка — по расписанию
    }
  }, config.cleanupIntervalMs);

  let stopping = false;
  const stop = async (signal: string) => {
    if (stopping) return;
    stopping = true;
    logger.info({ signal }, 'shutting down');
    setTimeout(() => {
      logger.error('shutdown timed out');
      process.exit(1);
    }, SHUTDOWN_TIMEOUT_MS).unref();
    try {
      await app.close(); // новых не принимаем, начатые доводим до ответа
      await cleanup.stop();
      await db.destroy();
      logger.info('stopped');
    } catch (err) {
      logger.error({ err }, 'shutdown failed');
      process.exitCode = 1;
    }
  };
  process.on('SIGTERM', stop);
  process.on('SIGINT', stop);

  try {
    await app.listen({ host: config.host, port: config.port });
  } catch (err) {
    logger.fatal({ err }, 'cannot listen');
    process.exitCode = 1;
    await stop('startup failure');
  }
}

try {
  await start(loadConfig(process.env));
} catch (e) {
  if (!(e instanceof ConfigError)) throw e;
  console.error(e.message);
  process.exitCode = 1;
}
