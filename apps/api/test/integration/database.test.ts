import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { deleteExpiredSessions } from '../../src/modules/sessions/cleanup';
import type { Db } from '../../src/platform/db/database';
import { appUrl, createEmptyDatabase, dropDatabase, runMigrations } from '../support/databases';
import { createFlakyProxy } from '../support/flakyProxy';
import { DEMO, HOUR, ORDER, openTestDatabase, problem, useHarness } from '../support/harness';

const h = useHarness();

describe('схема', () => {
  it('не принимает невозможные состояния даже в обход кода', async () => {
    await h.visitor().goto('invoiced');
    const rejected = (sql: string, constraint: string) => expect(h.sql(sql)).rejects.toMatchObject({ constraint });
    await rejected(`UPDATE orders SET processing = 'shipped'`, 'orders_fulfilled_only_when_paid');
    await rejected(`UPDATE order_items SET state = 'matched' WHERE position = 10`, 'order_items_matched_has_price');
    await rejected('UPDATE order_items SET line_total_kopecks = 0 WHERE position = 1', 'order_items_total_matches');
    await rejected('UPDATE order_items SET line_total_kopecks = NULL WHERE position = 1', 'order_items_total_matches');
    await rejected(`INSERT INTO invoices SELECT order_id, 'SECOND', 100, '{1}', now() FROM invoices`, 'invoices_one_issued_key');
  });

  it('миграции работают на пустой базе, повторно и одновременно', async () => {
    const name = `${h.databaseName}_m`;
    await createEmptyDatabase(name);
    try {
      const [a, b] = await Promise.all([runMigrations(name), runMigrations(name)]);
      expect([...a, ...b]).toEqual(['0001_initial-schema']);
      expect(await runMigrations(name)).toEqual([]);
    } finally {
      await dropDatabase(name);
    }
  });
});

describe('очистка', () => {
  it('удаляет истёкшие сессии со всем содержимым и не трогает живые', async () => {
    const [old, alive] = [h.visitor(), h.visitor()];
    await old.goto('completed');
    await h.sql(`UPDATE sessions SET created_at = now() - interval '2 days', expires_at = now() - interval '1 day'`);
    await alive.goto('decision');
    expect(await deleteExpiredSessions(h.db, new Date())).toBe(1);
    expect(await h.count('sessions')).toBe(1);
    expect(await h.count('order_items')).toBe(10);
    expect(await h.count('commands')).toBe(1);
    expect((await alive.view()).processing).toBe('awaiting_decision');
  });

  it('несколько экземпляров делят работу: каждая сессия удаляется один раз, за один заход уходит больше порции', async () => {
    await h.sql(`INSERT INTO sessions SELECT rpad(n::text, 43, 'x'), now() - interval '2 days', now() - interval '1 day' FROM generate_series(1, 450) n`);
    const deleted = await Promise.all([1, 2, 3].map(() => deleteExpiredSessions(h.db, new Date())));
    expect(deleted.reduce((a, b) => a + b)).toBe(450);
    expect(await h.count('sessions')).toBe(0);
  });

  it('останавливается по сигналу', async () => {
    await h.sql(`INSERT INTO sessions VALUES (rpad('', 43, 'x'), now() - interval '2 days', now() - interval '1 day')`);
    expect(await deleteExpiredSessions(h.db, new Date(), AbortSignal.abort())).toBe(0);
  });
});

describe('база недоступна', () => {
  let proxy: Awaited<ReturnType<typeof createFlakyProxy>>;
  let db: Db;
  let app: Awaited<ReturnType<typeof h.startApp>>;
  const lost: Error[] = [];

  beforeAll(async () => {
    proxy = await createFlakyProxy(appUrl(h.databaseName));
    db = openTestDatabase(proxy.url, (...args: unknown[]) => void lost.push(args[0] as Error));
    app = await h.startApp({ db });
  });
  afterAll(async () => {
    proxy.setSilent(false);
    await db.destroy();
    await proxy.down();
  });

  it('503 без внутренних подробностей, гость видит заявку; после возвращения базы всё работает без перезапуска', async () => {
    const v = h.visitor(app);
    const before = await v.goto('completed');
    await proxy.down();
    const r = await v.get(ORDER);
    expect(problem(r)).toBe('503 unavailable');
    expect(r.body).not.toMatch(/ECONN|127\.0\.0\.1|terminated/i);
    expect(problem(await v.post(`${DEMO}/scenario`, { scenario: 'received' }))).toBe('503 unavailable');
    expect((await app.inject('/api/ready')).statusCode).not.toBe(200);
    expect((await app.inject('/api/health')).json()).toEqual({ status: 'ok' });
    expect((await h.visitor(app).view()).processing).toBe('invoiced');

    await proxy.up();
    expect(await v.view()).toEqual(before);
    expect((await app.inject('/api/ready')).statusCode).toBe(200);
  });

  it('обрыв соединения посреди транзакции не роняет процесс, запись откатывается', async () => {
    const v = h.visitor(app);
    const before = await v.goto('invoiced');
    const held = db.transaction().execute(async (trx) => {
      await trx.updateTable('orders').set({ version: 400 }).execute();
      await h.sql(`SELECT pg_terminate_backend(pid) FROM pg_stat_activity WHERE datname = current_database() AND state = 'idle in transaction'`);
      await new Promise((resolve) => setTimeout(resolve, 100)); // соединение занято, но запроса на нём нет
      await trx.selectFrom('orders').select('id').execute();
    });
    await expect(held).rejects.toThrow();
    expect(lost.length).toBeGreaterThan(0);
    expect(await v.view()).toEqual(before);
  });

  it('база молчит: ответ приходит раньше 8 секунд клиента, зависшие соединения не остаются в пуле', { timeout: 20_000 }, async () => {
    const v = h.visitor(app);
    const before = await v.goto('invoiced');
    proxy.setSilent(true);
    const started = Date.now();
    const responses = await Promise.all([v.get(ORDER), v.post(`${ORDER}/payment-report`, { expectedVersion: before.version })]);
    expect(responses.map(problem)).toEqual(['503 unavailable', '503 unavailable']);
    expect(Date.now() - started).toBeLessThan(7500);
    proxy.setSilent(false);
    expect((await v.view()).number).toBe('853933');
  });

  it('заявка надолго заблокирована: 503, а не вечное ожидание', { timeout: 10_000 }, async () => {
    const v = h.visitor();
    const { version } = await v.goto('invoiced');
    await h.db.transaction().execute(async (trx) => {
      await trx.selectFrom('orders').select('id').forUpdate().execute();
      expect(problem(await v.post(`${ORDER}/payment-report`, { expectedVersion: version }))).toBe('503 unavailable');
    });
    expect((await v.view()).version).toBe(version);
  });
});

it('срок сессии — ровно сутки', async () => {
  const at = new Date('2026-12-26T10:00:00Z');
  await h.visitor(await h.startApp({ service: { clock: () => at } })).goto('received');
  const [row] = await h.sql<{ expires_at: Date }>('SELECT expires_at FROM sessions');
  expect(row!.expires_at.getTime() - at.getTime()).toBe(24 * HOUR);
});
