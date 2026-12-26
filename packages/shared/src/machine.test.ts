import { describe, expect, it } from 'vitest';
import {
  DEMO_ACTION_IDS,
  DomainError,
  SCENARIOS,
  availableDemoActions,
  buildScenario,
  decide,
  demoCommand,
  scenarioOf,
  sourceOffers,
  sourceOrder,
  type Command,
  type OrderState,
} from './index';

const now = '2026-12-26T12:00:00.000Z';
const buyer = { actor: 'buyer', now } as const;
const manager = { actor: 'manager', now } as const;

const code = (fn: () => unknown) => {
  try {
    fn();
  } catch (e) {
    if (e instanceof DomainError) return e.code;
    throw e;
  }
  return 'ok';
};

/** Инварианты, которые обязаны держаться в любом достижимом состоянии. */
function assertInvariants(s: OrderState) {
  expect(s.invoice === null).toBe(s.payment === 'not_invoiced');
  if (['assembling', 'shipped', 'completed'].includes(s.processing)) expect(s.payment).toBe('paid');
  for (const i of s.items) {
    if (i.state === 'matched') expect(i.offer!.lineTotalKopecks).toBe(i.quantity * i.offer!.unitPriceKopecks);
    else expect(i.offer).toBeNull();
    if (i.fulfillment !== 'none') expect(s.payment).toBe('paid');
  }
  if (s.invoice) expect(s.invoice).toMatchObject({ amountKopecks: 13_178_600, itemIds: [1, 2, 3, 4, 5, 6, 7, 8, 9] });
}

describe('учебные данные', () => {
  it('сумма строки = количество × цена, итог 131 786 ₽, счётчики сходятся', () => {
    for (const { itemId, offer } of sourceOffers) {
      expect(offer.lineTotalKopecks).toBe(sourceOrder.items.find((i) => i.id === itemId)!.quantity * offer.unitPriceKopecks);
    }
    expect(sourceOffers.reduce((a, o) => a + o.offer.lineTotalKopecks, 0)).toBe(sourceOrder.totalKopecks);
    expect(sourceOrder.totalKopecks).toBe(13_178_600);
    expect(sourceOffers).toHaveLength(sourceOrder.processedCount);
    expect(sourceOrder.items).toHaveLength(sourceOrder.totalCount);
  });
});

describe('машина состояний', () => {
  it('каждый демо-сценарий достижим настоящими командами и сохраняет инварианты', () => {
    for (const { id } of SCENARIOS) {
      const s = buildScenario(id);
      expect(scenarioOf(s)).toBe(id);
      expect(s.items).toHaveLength(10);
      const times = s.events.map((e) => Date.parse(e.at));
      expect([...times].sort((a, b) => a - b)).toEqual(times);
      assertInvariants(s);
    }
  });

  it('обход всех достижимых состояний: инварианты держатся, тупиков нет', () => {
    const key = (s: OrderState) => JSON.stringify([s.processing, s.payment, s.decision, s.items.map((i) => i.state)]);
    const seen = new Map<string, OrderState>();
    const queue = [buildScenario('received')];
    while (queue.length) {
      const s = queue.pop()!;
      if (seen.has(key(s))) continue;
      seen.set(key(s), s);
      assertInvariants(s);

      const moves: [Command, 'buyer' | 'manager'][] = [
        [{ type: 'answer_decision', answer: 'invoice_now' }, 'buyer'],
        [{ type: 'answer_decision', answer: 'wait_all' }, 'buyer'],
        [{ type: 'report_payment' }, 'buyer'],
        ...availableDemoActions(s).map((a) => [demoCommand(s, a)!, 'manager'] as [Command, 'manager']),
      ];
      const nexts = moves.flatMap(([command, actor]) => {
        try {
          return [decide(s, command, { actor, now })];
        } catch (e) {
          expect(e).toBeInstanceOf(DomainError);
          return [];
        }
      });
      for (const n of nexts) expect(n.version).toBe(s.version + 1);
      if (!['completed', 'cancelled'].includes(s.processing)) expect(nexts.length).toBeGreaterThan(0);
      else expect(nexts).toHaveLength(0);
      queue.push(...nexts);
    }
    expect(new Set([...seen.values()].map((s) => s.processing)).size).toBe(8);
  });

  it('роли: покупатель не подтверждает оплату, менеджер не отвечает за покупателя', () => {
    expect(code(() => decide(buildScenario('verifying'), { type: 'confirm_payment' }, buyer))).toBe('forbidden_command');
    expect(code(() => decide(buildScenario('invoiced'), { type: 'report_payment' }, manager))).toBe('forbidden_command');
  });

  it('недопустимые переходы отклоняются и не меняют исходное состояние', () => {
    const s = buildScenario('invoiced');
    const before = JSON.parse(JSON.stringify(s)) as OrderState;
    expect(code(() => decide(s, { type: 'ship', trackingNumber: 'X' }, manager))).toBe('invalid_transition');
    decide(s, { type: 'report_payment' }, buyer);
    expect(s).toEqual(before);
    expect(code(() => decide(buildScenario('verifying'), { type: 'report_payment' }, buyer))).toBe('invalid_transition');
    expect(code(() => decide(buildScenario('verifying'), { type: 'cancel' }, manager))).toBe('invalid_transition');
    expect(code(() => decide(buildScenario('shipped'), { type: 'deliver' }, manager))).toBe('invalid_transition');
  });

  it('предложение с нулевой ценой или неверной суммой не принимается', () => {
    const s = decide(buildScenario('received'), { type: 'start_matching' }, manager);
    const offer = sourceOffers[0]!.offer;
    const match = (patch: object) => code(() => decide(s, { type: 'match_items', offers: [{ itemId: 1, offer: { ...offer, ...patch } }] }, manager));
    expect(match({ unitPriceKopecks: 0, lineTotalKopecks: 0 })).toBe('invalid_command');
    expect(match({ lineTotalKopecks: 1 })).toBe('invalid_command');
    expect(match({})).toBe('ok');
  });

  it('«дождаться всех»: покупатель может передумать, счёт выставляется сразу', () => {
    const waiting = decide(buildScenario('decision'), { type: 'answer_decision', answer: 'wait_all' }, buyer);
    expect(waiting).toMatchObject({ processing: 'matching', decision: 'wait_all', invoice: null });
    const invoiced = decide(waiting, { type: 'answer_decision', answer: 'invoice_now' }, buyer);
    expect(invoiced).toMatchObject({ processing: 'invoiced', payment: 'awaiting_payment' });
  });

  it('выставленный счёт не меняется, когда позицию 10 исключают', () => {
    const s = buildScenario('invoiced');
    const after = decide(s, demoCommand(s, 'exclude_pending')!, manager);
    expect(after.invoice).toEqual(s.invoice);
  });

  it('платёж не найден: счёт тот же, снова ждём оплату; можно сообщить ещё раз или отменить', () => {
    const reported = buildScenario('verifying');
    const rejected = decide(reported, { type: 'reject_payment' }, manager);
    expect(rejected).toMatchObject({ processing: 'invoiced', payment: 'awaiting_payment', invoice: reported.invoice });
    expect(rejected.dates.paymentReportedAt).toBeUndefined();
    expect(reported.dates.paymentReportedAt).toBeDefined();
    expect(decide(rejected, { type: 'report_payment' }, buyer).payment).toBe('verifying');
    expect(code(() => decide(rejected, { type: 'cancel' }, manager))).toBe('ok');
    expect(code(() => decide(rejected, { type: 'reject_payment' }, manager))).toBe('invalid_transition');
    expect(code(() => decide(reported, { type: 'reject_payment' }, buyer))).toBe('forbidden_command');
  });

  it('отмена отзывает счёт', () => {
    expect(decide(buildScenario('invoiced'), { type: 'cancel' }, manager)).toMatchObject({ processing: 'cancelled', payment: 'not_invoiced', invoice: null });
  });

  it('доступные действия менеджера всегда выполнимы', () => {
    for (const { id } of SCENARIOS) {
      const s = buildScenario(id);
      const available = availableDemoActions(s);
      for (const a of DEMO_ACTION_IDS) {
        const command = demoCommand(s, a);
        if (available.includes(a)) expect(code(() => decide(s, command!, manager))).toBe('ok');
      }
    }
    expect(availableDemoActions(buildScenario('completed'))).toEqual([]);
  });
});
