import type { LoggerOptions } from 'pino';

/**
 * Ошибка для журнала. Поля перечислены явно: у ошибок PostgreSQL есть `detail` и `where` со значениями
 * строк, им в журнале не место.
 */
export function describeError(error: unknown): object {
  if (!(error instanceof Error)) return { message: 'не Error', type: typeof error };
  const { code, constraint } = error as Error & { code?: unknown; constraint?: unknown };
  return {
    type: error.name,
    message: error.message,
    ...(typeof code === 'string' && { code }),
    ...(typeof constraint === 'string' && { constraint }),
    stack: error.stack,
    ...(error.cause !== undefined && { cause: describeError(error.cause) }),
  };
}

/** JSON-строка на событие. Ни токенов, ни IP: журнал можно показывать кому угодно. */
export const loggerOptions = (level: string): LoggerOptions => ({
  level,
  base: undefined,
  timestamp: () => `,"time":"${new Date().toISOString()}"`,
  formatters: { level: (label) => ({ level: label }) },
  serializers: { err: describeError },
});
