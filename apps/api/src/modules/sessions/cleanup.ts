import type { Db } from '../../platform/db/database';

const BATCH = 100;

/**
 * Удаляет истёкшие сессии вместе с заявками. Порциями — чтобы не держать долгих блокировок.
 * SKIP LOCKED позволяет нескольким экземплярам чистить одновременно: каждый берёт свои строки.
 */
export async function deleteExpiredSessions(db: Db, now: Date, signal?: AbortSignal): Promise<number> {
  let deleted = 0;
  while (!signal?.aborted) {
    const rows = await db
      .deleteFrom('sessions')
      .where('id', 'in', (eb) =>
        eb.selectFrom('sessions').select('id').where('expires_at', '<=', now).orderBy('expires_at').limit(BATCH).forUpdate().skipLocked(),
      )
      .returning('id')
      .execute();
    deleted += rows.length;
    if (rows.length < BATCH) break;
  }
  return deleted;
}

/** Повторяет задачу до остановки. Следующий запуск — через `intervalMs` после конца предыдущего, поэтому они не накладываются. */
export function runPeriodically(task: (signal: AbortSignal) => Promise<void>, intervalMs: number) {
  const controller = new AbortController();
  let timer: NodeJS.Timeout | undefined;
  let running: Promise<void> = Promise.resolve();
  const tick = () => {
    running = task(controller.signal).finally(() => {
      if (!controller.signal.aborted) timer = setTimeout(tick, intervalMs);
    });
  };
  tick();
  return {
    /** Дожидается текущей порции, новых не начинает. */
    async stop() {
      controller.abort();
      clearTimeout(timer);
      await running;
    },
  };
}
