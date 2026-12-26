import type { FastifyBaseLogger } from 'fastify';
import { AppError } from '../errors';

export interface RateLimiter {
  /** true — запрос укладывается в лимит. */
  hit(key: string): Promise<boolean>;
}

const WINDOW_MS = 60_000;

/**
 * Счётчик на минуту в памяти процесса: верен, пока экземпляр один. Для нескольких нужна реализация
 * на общем хранилище с тем же интерфейсом. Число ключей ограничено, самый старый вытесняется,
 * поэтому перебор адресов не съест память.
 */
export function createMemoryRateLimiter(limit: number, { maxKeys = 50_000, now = Date.now } = {}): RateLimiter {
  const windows = new Map<string, { count: number; endsAt: number }>();
  return {
    async hit(key) {
      const at = now();
      let window = windows.get(key);
      if (!window || window.endsAt <= at) {
        windows.delete(key); // новое окно встаёт в конец очереди на вытеснение
        if (windows.size >= maxKeys) windows.delete(windows.keys().next().value!);
        window = { count: 0, endsAt: at + WINDOW_MS };
        windows.set(key, window);
      }
      return ++window.count <= limit;
    },
  };
}

export async function enforceLimit(limiter: RateLimiter, key: string, log: FastifyBaseLogger) {
  let allowed = true;
  try {
    allowed = await limiter.hit(key);
  } catch (e) {
    // сбой лимитера не должен ронять кабинет: за ним стоят предел живых сессий и предел действий в сессии
    log.warn({ err: e }, 'rate limiter failed');
  }
  if (!allowed) throw new AppError('rate_limited', 'Слишком много запросов. Подождите минуту и повторите');
}
