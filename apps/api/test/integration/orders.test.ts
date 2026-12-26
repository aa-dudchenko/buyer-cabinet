import type { LightMyRequestResponse } from 'fastify';
import { DEMO_ACTION_IDS, SCENARIO_IDS } from '@bc/shared';
import { describe, expect, it } from 'vitest';
import { deleteExpiredSessions } from '../../src/modules/sessions/cleanup';
import { DEMO, ORDER, PDF, order, problem, useHarness } from '../support/harness';

const h = useHarness();

describe('просмотр', () => {
  it('новый посетитель видит учебные данные, в базу ничего не пишется', async () => {
    const v = h.visitor();
    const o = await v.view();
    expect(o).toMatchObject({ number: '853933', processing: 'invoiced', payment: 'awaiting_payment', invoice: { amountKopecks: 13_178_600 } });
    expect(o.items.find((i) => i.id === 10)).toMatchObject({ state: 'searching', offer: null });
    expect(v.cookie).toBeNull();
    expect(await h.count('sessions')).toBe(0);
  });

  it('неизвестная заявка и неизвестный адрес → 404 problem+json', async () => {
    const v = h.visitor();
    expect(problem(await v.get('/api/orders/1'))).toBe('404 not_found');
    expect(problem(await v.get('/api/nope'))).toBe('404 not_found');
    expect(problem(await v.get('/api'))).toBe('404 not_found');
  });

  it('время отдаётся в UTC: и гостю, и после записи', async () => {
    const v = h.visitor();
    expect((await v.view()).createdAt).toBe('2026-12-14T06:12:00.000Z');
    expect((await v.goto('completed')).dates.deliveredAt).toBe('2026-12-25T09:40:00.000Z');
  });
});

describe('действия', () => {
  it('состояние сохраняется в базе ровно таким, каким его вернула команда', async () => {
    const v = h.visitor();
    for (const id of ['received', 'matching', 'decision', 'invoiced', 'verifying', 'assembling', 'shipped', 'completed'] as const) {
      const returned = await v.goto(id);
      expect(await v.view()).toEqual(returned);
    }
  });

  it('полный путь заявки через API, история копится, версия растёт на 1', async () => {
    const v = h.visitor();
    let o = await v.goto('received');
    const step = async (r: LightMyRequestResponse) => {
      const next = order(r);
      expect(next.version).toBe(o.version + 1);
      expect(next.events.length).toBeGreaterThan(o.events.length);
      expect(await v.view()).toEqual(next);
      o = next;
    };
    for (const a of ['start_matching', 'match_next', 'match_next', 'request_decision'] as const) await step(await v.act(a));
    await step(await v.post(`${ORDER}/decision`, { answer: 'wait_all', expectedVersion: o.version }));
    expect(o).toMatchObject({ processing: 'matching', decision: 'wait_all' });
    await step(await v.post(`${ORDER}/decision`, { answer: 'invoice_now', expectedVersion: o.version }));
    await step(await v.post(`${ORDER}/payment-report`, { expectedVersion: o.version }));
    for (const a of ['confirm_payment', 'ship', 'exclude_pending', 'deliver'] as const) await step(await v.act(a));
    expect(o).toMatchObject({ processing: 'completed', payment: 'paid', invoice: { amountKopecks: 13_178_600 } });
  });

  it('первое действие создаёт сессию с безопасной cookie, в базе — только хеш токена', async () => {
    const v = h.visitor();
    const { version } = await v.view();
    const r = await v.post(`${ORDER}/payment-report`, { expectedVersion: version });
    expect(order(r).payment).toBe('verifying');
    const cookie = r.headers['set-cookie'] as string;
    for (const part of ['__Host-bc_session=', 'HttpOnly', 'Secure', 'SameSite=Strict', 'Path=/', 'Max-Age=86400']) expect(cookie).toContain(part);
    const token = v.cookie!.split('=')[1]!;
    const [row] = await h.sql<{ id: string }>('SELECT id FROM sessions');
    expect(row!.id).not.toBe(token);
    expect((await v.view()).payment).toBe('verifying');
  });

  it('недопустимый переход → 409, состояние не меняется', async () => {
    const v = h.visitor();
    const before = await v.goto('invoiced');
    expect(problem(await v.act('ship'))).toBe('409 invalid_transition');
    expect(await v.view()).toEqual(before);
  });

  it('счёт отдаётся как PDF для просмотра; отмена его отзывает', async () => {
    const v = h.visitor();
    await v.goto('invoiced');
    const pdf = await v.get(PDF);
    expect(pdf.statusCode).toBe(200);
    expect(pdf.headers).toMatchObject({ 'content-type': 'application/pdf', 'content-disposition': 'inline; filename="invoice-DEMO-853933.pdf"' });
    order(await v.act('cancel'));
    expect(problem(await v.get(PDF))).toBe('404 not_found');
    expect(await h.sql('SELECT status FROM invoices')).toEqual([{ status: 'void' }]);
  });
});

describe('гонки и повторы', () => {
  it('две одновременные команды на одной версии: одна проходит, вторая получает 409, половинчатой записи нет', async () => {
    const v = h.visitor();
    for (let round = 0; round < 10; round++) {
      const { version, events } = await v.goto('invoiced');
      const [a, b] = await Promise.all([
        v.post(`${ORDER}/payment-report`, { expectedVersion: version }),
        v.post(`${DEMO}/actions`, { action: 'exclude_pending', expectedVersion: version }),
      ]);
      expect([a.statusCode, b.statusCode].sort()).toEqual([200, 409]);
      const o = await v.view();
      expect(o).toEqual(order(a.statusCode === 200 ? a : b));
      expect(o.version).toBe(version + 1);
      expect(o.events).toHaveLength(events.length + 1);
    }
  });

  it('команда, дождавшаяся чужой, видит заявку целиком новой: и шапку, и содержимое', async () => {
    const v = h.visitor();
    await v.goto('received');
    // сценарии версию не проверяют, поэтому проходят все; каждая команда строится на результате предыдущей
    const results = await Promise.all((['matching', 'completed', 'decision', 'shipped'] as const).map((s) => v.goto(s)));
    expect(new Set(results.map((o) => o.version)).size).toBe(4);
    const last = results.reduce((a, b) => (a.version > b.version ? a : b));
    expect(await v.view()).toEqual(last);

    // «другая вкладка» держит блокировку и меняет и шапку, и историю; команда, ждавшая её, обязана увидеть всё
    const before = await v.goto('invoiced');
    const other = h.db.transaction().execute(async (trx) => {
      const { id } = await trx.selectFrom('orders').select('id').forUpdate().executeTakeFirstOrThrow();
      const waiting = v.post(`${DEMO}/actions`, { action: 'exclude_pending', expectedVersion: before.version + 1 });
      await new Promise((resolve) => setTimeout(resolve, 200));
      await trx.updateTable('orders').set({ version: before.version + 1 }).where('id', '=', id).execute();
      await trx
        .insertInto('order_events')
        .values({ order_id: id, seq: before.events.length + 1, at: new Date(), actor: 'manager', payload: '{"type":"matching_started"}' })
        .execute();
      return { waiting }; // в обёртке, чтобы не ждать здесь: команда продолжится только после commit
    });
    const after = order(await (await other).waiting);
    expect(after.version).toBe(before.version + 2);
    expect(after.events).toHaveLength(before.events.length + 2);
    expect(await v.view()).toEqual(after);
  });

  it('чтение во время записи не смешивает версии', async () => {
    const v = h.visitor();
    await v.goto('received');
    const sizes = { received: (await v.view()).events.length, completed: (await v.goto('completed')).events.length };
    const writes = (async () => {
      for (let i = 0; i < 20; i++) await v.goto(i % 2 ? 'completed' : 'received');
    })();
    let reading = true;
    void writes.finally(() => (reading = false));
    while (reading) {
      const o = await v.view();
      expect(o.events).toHaveLength(sizes[o.processing as keyof typeof sizes]);
      expect(o.invoice === null).toBe(o.processing === 'received');
    }
    await writes;
  });

  it('подтверждение оплаты против «платёж не найден»: побеждает ровно одно', async () => {
    const v = h.visitor();
    for (let round = 0; round < 10; round++) {
      const { version } = await v.goto('verifying');
      const send = (action: string) => v.post(`${DEMO}/actions`, { action, expectedVersion: version });
      const [confirmed, rejected] = await Promise.all([send('confirm_payment'), send('reject_payment')]);
      expect([confirmed.statusCode, rejected.statusCode].sort()).toEqual([200, 409]);
      const o = await v.view();
      expect(o.payment).toBe(confirmed.statusCode === 200 ? 'paid' : 'awaiting_payment');
      expect(o.dates.paymentReportedAt === undefined).toBe(rejected.statusCode === 200);
    }
  });

  it('шторм: действия, сценарии, повторы и чтения вперемешку на двух экземплярах сервера', async () => {
    const v = h.visitor();
    const start = await v.goto('received');
    const twin = h.visitor(await h.startApp());
    twin.cookie = v.cookie;
    const pick = <T>(list: readonly T[], n: number) => list[n % list.length]!;
    const applied = new Map<number, string>();
    let writes = 0;
    for (let wave = 0; wave < 12; wave++) {
      const { version } = await v.view();
      const results = await Promise.all(
        Array.from({ length: 12 }, async (_, i) => {
          const client = i % 2 ? v : twin;
          if (i % 4 === 3) return void (await client.view());
          const n = wave * 12 + i;
          const headers = { 'idempotency-key': crypto.randomUUID() };
          const send = (c: typeof v) =>
            i === 0 ? c.post(`${DEMO}/scenario`, { scenario: pick(SCENARIO_IDS, n) }, headers) : c.post(`${DEMO}/actions`, { action: pick(DEMO_ACTION_IDS, n), expectedVersion: version }, headers);
          return Promise.all([send(client), send(client === v ? twin : v)]); // тот же запрос дважды сразу
        }),
      );
      for (const r of results.flat()) {
        if (!r) continue;
        expect([200, 409]).toContain(r.statusCode);
        if (r.statusCode !== 200 || r.headers['idempotent-replayed']) continue;
        writes++;
        expect(applied.has(order(r).version)).toBe(false);
        applied.set(order(r).version, r.body);
      }
    }
    // каждая версия выдана ровно одной команде, пропусков нет, на экране — результат последней
    const last = await v.view();
    expect(last.version).toBe(start.version + writes);
    expect(last).toEqual(JSON.parse(applied.get(last.version)!).order);
    expect(await h.count('commands')).toBe(writes + 1);
  });

  it('сессия истекла и удаляется очисткой прямо во время действий: ни сбоев, ни обрывков', async () => {
    for (let round = 0; round < 10; round++) {
      const v = h.visitor();
      const { version } = await v.goto('invoiced');
      const old = v.cookie;
      const responses = Promise.all([1, 2, 3].map(() => v.post(`${ORDER}/payment-report`, { expectedVersion: version })));
      await h.sql(`UPDATE sessions SET created_at = now() - interval '2 days', expires_at = now() - interval '1 second'`);
      await Promise.all([deleteExpiredSessions(h.db, new Date()), deleteExpiredSessions(h.db, new Date())]);
      // действие, не заставшее сессию, не применяется к чужому экрану, а получает конфликт версий
      for (const r of await responses) expect([200, 409]).toContain(r.statusCode);
      expect(v.cookie).toBe(old);
      expect(await h.count('sessions')).toBe(0);
      expect((await v.view()).payment).toBe('awaiting_payment');
    }
    for (const table of ['orders', 'order_items', 'order_events', 'invoices', 'commands']) expect(await h.count(table)).toBe(0);
  });

  it('скачивание счёта во время отмены: либо файл, либо «отозван», но не сбой', async () => {
    const v = h.visitor();
    for (let round = 0; round < 10; round++) {
      const { version } = await v.goto('invoiced');
      const cancel = v.post(`${DEMO}/actions`, { action: 'cancel', expectedVersion: version });
      const files = await Promise.all([1, 2, 3, 4].map(() => v.get(PDF)));
      for (const r of files) expect([200, 404]).toContain(r.statusCode);
      order(await cancel);
      expect((await v.get(PDF)).statusCode).toBe(404);
    }
  });

  it('занятая версия в журнале команд: запись откатывается целиком (второй рубеж)', async () => {
    const v = h.visitor();
    const before = await v.goto('invoiced');
    await h.sql(`INSERT INTO commands SELECT id, $1, gen_random_uuid(), '{}', now() FROM orders`, [before.version + 1]);
    expect(problem(await v.post(`${ORDER}/payment-report`, { expectedVersion: before.version }))).toBe('409 version_conflict');
    expect(await v.view()).toEqual(before);
  });

  it('повтор с тем же ключом не выполняется дважды — и последовательно, и параллельно', async () => {
    const v = h.visitor();
    const { version } = await v.goto('invoiced');
    const key = { 'idempotency-key': crypto.randomUUID() };
    const send = () => v.post(`${ORDER}/payment-report`, { expectedVersion: version }, key);
    const parallel = await Promise.all([send(), send(), send(), send()]);
    const later = await send();
    for (const r of [...parallel, later]) expect(order(r).version).toBe(version + 1);
    expect(parallel.filter((r) => r.headers['idempotent-replayed'] === 'true')).toHaveLength(3);
    expect(later.headers['idempotent-replayed']).toBe('true');
  });

  it('тот же ключ для другого запроса → 422', async () => {
    const v = h.visitor();
    const { version } = await v.goto('invoiced');
    const key = { 'idempotency-key': crypto.randomUUID() };
    order(await v.post(`${ORDER}/payment-report`, { expectedVersion: version }, key));
    expect(problem(await v.post(`${DEMO}/scenario`, { scenario: 'received' }, key))).toBe('422 idempotency_mismatch');
  });

  it('действие на устаревшем экране → 409 version_conflict', async () => {
    const v = h.visitor();
    const { version } = await v.goto('invoiced');
    await v.goto('decision');
    expect(problem(await v.post(`${ORDER}/payment-report`, { expectedVersion: version }))).toBe('409 version_conflict');
  });
});
