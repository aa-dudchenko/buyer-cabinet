import { DomainError, canDecide, createOrder, decide, type Command, type CommandContext } from './machine';
import { ORDER_NUMBER, SUPPLIER, sourceOffers, sourceOrder } from './source';
import type { OrderState } from './types';

/**
 * Демо-слой: готовые состояния и действия «за менеджера» для проверяющего.
 * Состояния не нарисованы вручную — каждое получено прогоном настоящих команд
 * через машину состояний, поэтому невозможных комбинаций не бывает.
 */
export const SCENARIOS = [
  { id: 'received', label: 'Принята', hint: 'Заявка только поступила, подбор не начат' },
  { id: 'matching', label: 'Подбор', hint: 'Подобрано 6 из 10, цены предварительные' },
  { id: 'decision', label: 'Нужен ответ', hint: 'Без ответа покупателя работа стоит' },
  { id: 'invoiced', label: 'Счёт', hint: 'Учебные данные: подобрано 9 из 10, не оплачено' },
  { id: 'verifying', label: 'Проверка оплаты', hint: 'Покупатель сообщил, что оплатил' },
  { id: 'assembling', label: 'Комплектация', hint: 'Оплата получена, заказ собирают' },
  { id: 'shipped', label: 'В доставке', hint: 'Заказ передан перевозчику' },
  { id: 'completed', label: 'Выполнена', hint: 'Заказ получен, позиция 10 исключена' },
] as const;

export type ScenarioId = (typeof SCENARIOS)[number]['id'];
export const SCENARIO_IDS = SCENARIOS.map((s) => s.id) as [ScenarioId, ...ScenarioId[]];
/** Ровно то, что лежит в учебных данных. */
export const SOURCE_SCENARIO: ScenarioId = 'invoiced';

export const isScenarioId = (v: unknown): v is ScenarioId => SCENARIO_IDS.includes(v as ScenarioId);

const PARTIAL_MATCHED_COUNT = 6;
const DEMO_TRACKING_NUMBER = `DEMO-TRK-${ORDER_NUMBER}`;

const PENDING_IDS = sourceOrder.items.filter((i) => !sourceOffers.some((o) => o.itemId === i.id)).map((i) => i.id);
const FIRST_BATCH = sourceOffers.slice(0, PARTIAL_MATCHED_COUNT);
const SECOND_BATCH = sourceOffers.slice(PARTIAL_MATCHED_COUNT);

/** Вымышленная хронология (МСК): в учебных данных дат нет, а без них история не читается. */
const CREATED_AT = '2026-12-14T09:12:00+03:00';
const STORY: { at: string; actor: CommandContext['actor']; command: Command; reaches?: ScenarioId }[] = [
  { at: '2026-12-14T09:40:00+03:00', actor: 'manager', command: { type: 'start_matching' } },
  { at: '2026-12-14T16:05:00+03:00', actor: 'manager', command: { type: 'match_items', offers: FIRST_BATCH }, reaches: 'matching' },
  { at: '2026-12-15T11:05:00+03:00', actor: 'manager', command: { type: 'match_items', offers: SECOND_BATCH } },
  { at: '2026-12-15T11:20:00+03:00', actor: 'manager', command: { type: 'request_decision' }, reaches: 'decision' },
  { at: '2026-12-15T11:48:00+03:00', actor: 'buyer', command: { type: 'answer_decision', answer: 'invoice_now' }, reaches: 'invoiced' },
  { at: '2026-12-16T10:15:00+03:00', actor: 'buyer', command: { type: 'report_payment' }, reaches: 'verifying' },
  { at: '2026-12-17T09:30:00+03:00', actor: 'manager', command: { type: 'confirm_payment' }, reaches: 'assembling' },
  { at: '2026-12-24T14:00:00+03:00', actor: 'manager', command: { type: 'ship', trackingNumber: DEMO_TRACKING_NUMBER }, reaches: 'shipped' },
  { at: '2026-12-25T11:10:00+03:00', actor: 'manager', command: { type: 'exclude_items', itemIds: PENDING_IDS } },
  { at: '2026-12-25T12:40:00+03:00', actor: 'manager', command: { type: 'deliver' }, reaches: 'completed' },
];

export function buildScenario(id: ScenarioId): OrderState {
  let state = createOrder({ number: ORDER_NUMBER, payer: sourceOrder.payer, supplierName: SUPPLIER.legalName, items: sourceOrder.items.map(({ id, clientName, quantity, unit }) => ({ id, clientName, quantity, unit })) }, CREATED_AT);
  if (id === 'received') return state;
  for (const step of STORY) {
    state = decide(state, step.command, { actor: step.actor, now: step.at });
    if (step.reaches === id) return state;
  }
  throw new Error(`Сценарий ${id} недостижим`);
}

/** Какому шагу демо-панели соответствует заявка; null — отменена, такого шага нет. */
export function scenarioOf(s: OrderState): ScenarioId | null {
  switch (s.processing) {
    case 'awaiting_decision':
      return 'decision';
    case 'invoiced':
      return s.payment === 'verifying' ? 'verifying' : 'invoiced';
    case 'cancelled':
      return null;
    default:
      return s.processing;
  }
}

/* ───────────────────── Действия «за менеджера» ───────────────────── */

export const DEMO_ACTIONS = [
  { id: 'start_matching', label: 'Начать подбор' },
  { id: 'match_next', label: 'Подобрать товары' },
  { id: 'request_decision', label: 'Спросить покупателя' },
  { id: 'issue_invoice', label: 'Выставить счёт' },
  { id: 'confirm_payment', label: 'Подтвердить оплату' },
  { id: 'reject_payment', label: 'Платёж не найден' },
  { id: 'ship', label: 'Отгрузить' },
  { id: 'deliver', label: 'Отметить доставку' },
  { id: 'exclude_pending', label: 'Исключить позицию 10' },
  { id: 'cancel', label: 'Отменить заявку' },
] as const;

export type DemoActionId = (typeof DEMO_ACTIONS)[number]['id'];
export const DEMO_ACTION_IDS = DEMO_ACTIONS.map((a) => a.id) as [DemoActionId, ...DemoActionId[]];

/**
 * Действие без параметров → команда с данными из учебного набора. Клиент не передаёт
 * ни цен, ни номеров строк, поэтому подставить чужую цену через демо-панель нельзя,
 * а в счёт всегда попадают те же 9 строк, что и в приложенный PDF.
 */
export function demoCommand(s: OrderState, action: DemoActionId): Command | null {
  const searching = (id: number) => s.items.some((i) => i.id === id && i.state === 'searching');
  switch (action) {
    case 'match_next': {
      const batch = [FIRST_BATCH, SECOND_BATCH].find((b) => b.some((o) => searching(o.itemId)));
      return batch ? { type: 'match_items', offers: batch } : null;
    }
    case 'exclude_pending':
      return PENDING_IDS.every(searching) ? { type: 'exclude_items', itemIds: PENDING_IDS } : null;
    case 'request_decision':
      // пока есть что подобрать, спрашивать рано
      return demoCommand(s, 'match_next') ? null : { type: 'request_decision' };
    case 'ship':
      return { type: 'ship', trackingNumber: DEMO_TRACKING_NUMBER };
    default:
      return { type: action };
  }
}

export type Operation =
  | { kind: 'buyer'; command: Command }
  | { kind: 'demo_action'; action: DemoActionId }
  | { kind: 'demo_scenario'; scenario: ScenarioId };

/** Всё, что посетитель может сделать с заявкой. Одно место для сервера и браузера. */
export function applyOperation(current: OrderState, operation: Operation, now: string): OrderState {
  if (operation.kind === 'demo_scenario') return { ...buildScenario(operation.scenario), version: current.version + 1 };
  if (operation.kind === 'buyer') return decide(current, operation.command, { actor: 'buyer', now });
  const command = demoCommand(current, operation.action);
  if (!command) throw new DomainError('invalid_transition', 'Это действие сейчас недоступно');
  return decide(current, command, { actor: 'manager', now });
}

export function availableDemoActions(s: OrderState): DemoActionId[] {
  return DEMO_ACTION_IDS.filter((id) => {
    const command = demoCommand(s, id);
    return command !== null && canDecide(s, command, 'manager');
  });
}
