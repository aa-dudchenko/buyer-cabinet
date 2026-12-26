import { SOURCE_SCENARIO, buildScenario, type OrderState } from '@bc/shared';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { MAX_VERSION, createOrderService, type Operation } from '../../src/modules/orders/application/orderService';
import type { LockedOrder, OrderStore, OrderTransaction } from '../../src/modules/orders/application/ports';
import { withUtcTimestamps } from '../../src/modules/orders/application/timestamps';

const NOW = new Date('2026-12-26T10:00:00Z');
const NUMBER = '853933';
const reportPayment = (expectedVersion: number): Operation => ({ kind: 'buyer', command: { type: 'report_payment' }, expectedVersion });

let stored: LockedOrder | null;
let done: unknown;
let live: number;
const tx = {
  lock: vi.fn<OrderTransaction['lock']>(async () => stored),
  findRequest: vi.fn<OrderTransaction['findRequest']>(async () => (done === undefined ? null : { request: done })),
  create: vi.fn<OrderTransaction['create']>(async () => {}),
  update: vi.fn<OrderTransaction['update']>(async () => {}),
  replace: vi.fn<OrderTransaction['replace']>(async () => {}),
};
const store = {
  find: vi.fn<OrderStore['find']>(async () => stored?.state ?? null),
  transaction: (work: (t: OrderTransaction) => Promise<unknown>) => work(tx),
  countLiveSessions: vi.fn(async () => live),
} as unknown as OrderStore & { find: ReturnType<typeof vi.fn> };
const openSession = vi.fn(async () => 'new-session');

const service = createOrderService({ store, invoiceFiles: { read: async () => Buffer.from('pdf') }, clock: () => NOW, sessionTtlMs: 1000, maxLiveSessions: 10 });
const execute = (operation: Operation, sessionId: string | null = 's') => service.execute({ sessionId, number: NUMBER, operation, idempotencyKey: 'k', openSession });
const own = (change: Partial<OrderState> = {}): LockedOrder => ({ id: 'o', state: { ...withUtcTimestamps(buildScenario('invoiced')), ...change } });

beforeEach(() => {
  vi.clearAllMocks();
  stored = null;
  done = undefined;
  live = 0;
});

describe('просмотр', () => {
  it('без сессии хранилище не вызывается вовсе', async () => {
    expect(await service.view(null, NUMBER)).toEqual(withUtcTimestamps(buildScenario(SOURCE_SCENARIO)));
    expect(store.find).not.toHaveBeenCalled();
  });
});

describe('команда над своей копией', () => {
  it('записывает результат один раз и новой сессии не открывает', async () => {
    stored = own();
    const { order, replayed } = await execute(reportPayment(stored.state.version));
    expect(order).toMatchObject({ payment: 'verifying', version: stored.state.version + 1, dates: { paymentReportedAt: NOW.toISOString() } });
    expect(replayed).toBe(false);
    expect(tx.update).toHaveBeenCalledExactlyOnceWith(stored, order, { idempotencyKey: 'k', request: reportPayment(stored.state.version), at: NOW });
    expect(openSession).not.toHaveBeenCalled();
  });

  it('повтор узнаётся по смыслу запроса, а не по порядку полей, и проверяется раньше версии', async () => {
    stored = own({ version: 9 });
    done = { expectedVersion: 8, command: { type: 'report_payment' }, kind: 'buyer' };
    expect(await execute(reportPayment(8))).toEqual({ order: stored.state, replayed: true });
    expect(tx.update).not.toHaveBeenCalled();
    await expect(execute(reportPayment(7))).rejects.toMatchObject({ code: 'idempotency_mismatch' });
  });

  it('повтор работает и на пределе числа действий, новая команда — нет', async () => {
    stored = own({ version: MAX_VERSION });
    await expect(execute({ kind: 'demo_scenario', scenario: 'received' })).rejects.toMatchObject({ code: 'demo_capacity' });
    done = { kind: 'demo_scenario', scenario: 'received' };
    expect((await execute({ kind: 'demo_scenario', scenario: 'received' })).replayed).toBe(true);
  });

  it('при заполненном сервере начатая сессия продолжает работать', async () => {
    stored = own();
    live = 10;
    await execute({ kind: 'demo_scenario', scenario: 'received' });
    expect(tx.replace).toHaveBeenCalledOnce();
    expect(store.countLiveSessions).not.toHaveBeenCalled();
  });
});

describe('первое действие', () => {
  it('создаёт копию со сроком жизни; неизвестная сессия приравнивается к её отсутствию', async () => {
    for (const session of [null, 'unknown']) {
      const { order } = await execute({ kind: 'demo_scenario', scenario: 'received' }, session);
      expect(tx.create).toHaveBeenLastCalledWith({ id: 'new-session', expiresAt: new Date(NOW.getTime() + 1000) }, order, expect.anything());
    }
  });

  it('недопустимая команда и заполненный сервер сессию не открывают', async () => {
    await expect(execute(reportPayment(1), null)).rejects.toMatchObject({ code: 'version_conflict' });
    live = 10;
    await expect(execute({ kind: 'demo_scenario', scenario: 'received' }, null)).rejects.toMatchObject({ code: 'demo_capacity' });
    expect(openSession).not.toHaveBeenCalled();
    expect(tx.create).not.toHaveBeenCalled();
  });
});
