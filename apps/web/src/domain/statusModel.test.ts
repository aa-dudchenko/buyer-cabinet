import { SCENARIOS, buildScenario, decide, demoCommand, type DemoActionId, type OrderState, type ScenarioId } from '@bc/shared';
import { describe, expect, it } from 'vitest';
import { toSnapshot } from './snapshot';
import { buildStages, countItems, describeStatus, describeTotal, etaSummary, paymentBadge } from './statusModel';

const view = (s: OrderState) => toSnapshot(s, (n) => `/pdf/${n}`);
const snap = (id: ScenarioId) => view(buildScenario(id));
const now = '2026-12-26T12:00:00Z';
const manager = (s: OrderState, a: DemoActionId) => decide(s, demoCommand(s, a)!, { actor: 'manager', now });
const waiting = () => decide(buildScenario('decision'), { type: 'answer_decision', answer: 'wait_all' }, { actor: 'buyer', now });

describe('тексты и расчёты для покупателя', () => {
  it('учебные данные: 9 из 10, 131 786 ₽, счёт можно скачать', () => {
    const s = snap('invoiced');
    expect(countItems(s.items)).toMatchObject({ matched: 9, total: 10, pricedKopecks: 13_178_600 });
    expect(s.invoice).toMatchObject({ href: '/pdf/DEMO-853933', amountKopecks: 13_178_600, itemsCount: 9 });
    expect(describeTotal(s).note).toContain('выставим отдельный счёт');
  });

  it('действие покупателя требуется только в «нужен ответ» и «ожидает оплаты»', () => {
    expect(SCENARIOS.map(({ id }) => describeStatus(snap(id)).action)).toEqual(['none', 'none', 'decision', 'pay', 'none', 'none', 'none', 'none']);
  });

  it('степпер: ровно один текущий этап, кроме выполненной заявки', () => {
    for (const { id } of SCENARIOS) {
      const active = buildStages(snap(id)).filter((s) => s.state === 'current' || s.state === 'attention');
      expect(active).toHaveLength(id === 'completed' ? 0 : 1);
    }
  });

  it('итог: может вырасти, пока есть позиции в подборе; до подбора суммы нет', () => {
    expect(describeTotal(snap('matching'))).toMatchObject({ amountKopecks: 6_432_400, note: expect.stringContaining('может вырасти') });
    expect(describeTotal(snap('completed')).caption).toBe('Итог заявки · оплачено');
    expect(describeTotal(snap('received')).amountKopecks).toBeNull();
  });

  it('«дождаться всех»: ответ можно изменить, но действие не помечено срочным', () => {
    expect(describeStatus(view(waiting())).action).toBe('change_decision');
  });

  it('все позиции закрыты до счёта: не обещаем рост итога', () => {
    const s = view(manager(waiting(), 'exclude_pending'));
    expect(describeStatus(s).title).toBe('Подбор завершён — готовим счёт');
    expect(describeTotal(s).note).not.toContain('вырасти');
  });

  it('отменённая заявка ничего не просит оплатить', () => {
    const s = view(manager(buildScenario('invoiced'), 'cancel'));
    expect(s.invoice).toBeNull();
    expect(paymentBadge(s).label).toBe('Не требуется');
    expect(describeTotal(s).amountKopecks).toBeNull();
  });

  it('отмена: про отозванный счёт пишем, только если он был', () => {
    const cancelled = (id: ScenarioId) => describeStatus(view(manager(buildScenario(id), 'cancel'))).text;
    expect(cancelled('invoiced')).toContain('счёт отозван');
    expect(cancelled('matching')).not.toContain('счёт');
  });

  it('платёж не найден: покупатель видит это, пока не сообщит об оплате снова', () => {
    const rejected = manager(buildScenario('verifying'), 'reject_payment');
    expect(describeStatus(view(rejected))).toMatchObject({ title: 'Платёж пока не нашли', action: 'pay' });
    const again = decide(rejected, { type: 'report_payment' }, { actor: 'buyer', now });
    expect(describeStatus(view(again)).title).toBe('Проверяем поступление оплаты');
  });

  it('в доставке: закрытие обещаем, только когда искать больше нечего', () => {
    const shipped = buildScenario('shipped');
    expect(describeStatus(view(shipped)).next).toContain('останется открытой');
    expect(describeStatus(view(manager(shipped, 'exclude_pending'))).next).toBe('После получения заявка будет закрыта.');
  });

  it('история: новые события сверху', () => {
    const { history } = snap('verifying');
    expect(history[0]).toMatchObject({ title: 'Вы сообщили об оплате' });
    expect(history.at(-1)).toMatchObject({ title: 'Заявка получена' });
  });

  it('сводка по срокам группирует позиции', () => {
    const text = etaSummary(snap('assembling').items);
    expect(text).toContain('позиции 1–7 — 2–3 рабочих дня после оплаты');
    expect(text).toContain('позиции 8–9 — 5–7 рабочих дней после оплаты');
  });
});
