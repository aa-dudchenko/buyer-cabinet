import { formatRub, sumKopecks } from './money';
import type {
  HistoryEvent,
  ItemFulfillment,
  ItemView,
  OrderDto,
  OrderItemDto,
  OrderSnapshot,
  PaymentStatus,
  ProcessingStatus,
} from './types';

/**
 * Демо-сценарии — снимки одной и той же заявки в разные моменты жизни.
 * Базовые данные (позиции, цены, реквизиты) всегда берутся из order.json;
 * сценарий меняет только статусы, видимость предложений и историю.
 * Состояние `invoiced` — ровно то, что лежит в учебных данных.
 */
export const SCENARIOS = [
  { id: 'received', label: 'Заявка принята', hint: 'Заявка только поступила, подбор не начат' },
  { id: 'matching', label: 'Идёт подбор', hint: 'Подобрано 6 из 10, цены предварительные' },
  { id: 'decision', label: 'Нужен ответ', hint: 'Без ответа покупателя работа стоит' },
  { id: 'invoiced', label: 'Счёт выставлен', hint: 'Учебные данные: 9 из 10, не оплачено', isSource: true },
  { id: 'verifying', label: 'Проверка оплаты', hint: 'Покупатель сообщил, что оплатил' },
  { id: 'assembling', label: 'Комплектация', hint: 'Оплата получена, заказ собирают' },
  { id: 'shipped', label: 'В доставке', hint: 'Заказ передан перевозчику' },
  { id: 'completed', label: 'Выполнена', hint: 'Заказ получен, позиция 10 исключена' },
] as const satisfies readonly { id: string; label: string; hint: string; isSource?: boolean }[];

export type ScenarioId = (typeof SCENARIOS)[number]['id'];
export const SOURCE_SCENARIO: ScenarioId = 'invoiced';

export function isScenarioId(value: unknown): value is ScenarioId {
  return SCENARIOS.some((s) => s.id === value);
}

interface ScenarioRule {
  processing: ProcessingStatus;
  payment: PaymentStatus;
  /** Какие строки видны как подобранные. */
  matching: 'none' | 'partial' | 'source' | 'source-excluding-pending';
  fulfillment: ItemFulfillment;
  invoice: boolean;
  /** Сколько событий истории уже произошло (по порядку TIMELINE). */
  historyUntil: TimelineKey;
}

const RULES: Record<ScenarioId, ScenarioRule> = {
  received: { processing: 'received', payment: 'not_invoiced', matching: 'none', fulfillment: 'none', invoice: false, historyUntil: 'received' },
  matching: { processing: 'matching', payment: 'not_invoiced', matching: 'partial', fulfillment: 'none', invoice: false, historyUntil: 'partial' },
  decision: { processing: 'awaiting_decision', payment: 'not_invoiced', matching: 'source', fulfillment: 'none', invoice: false, historyUntil: 'question' },
  invoiced: { processing: 'invoiced', payment: 'awaiting_payment', matching: 'source', fulfillment: 'none', invoice: true, historyUntil: 'invoiced' },
  verifying: { processing: 'invoiced', payment: 'verifying', matching: 'source', fulfillment: 'none', invoice: true, historyUntil: 'reported' },
  assembling: { processing: 'assembling', payment: 'paid', matching: 'source', fulfillment: 'assembling', invoice: true, historyUntil: 'paid' },
  shipped: { processing: 'shipped', payment: 'paid', matching: 'source', fulfillment: 'shipped', invoice: true, historyUntil: 'shipped' },
  completed: { processing: 'completed', payment: 'paid', matching: 'source-excluding-pending', fulfillment: 'delivered', invoice: true, historyUntil: 'excluded' },
};

/** Сколько позиций «уже подобрано» в сценарии промежуточного подбора. */
export const PARTIAL_MATCHED_COUNT = 6;
export const DEMO_TRACKING_NUMBER = 'DEMO-TRK-853933';

/** Вымышленная хронология (МСК). В учебных данных дат нет — они нужны для истории. */
const TIMELINE = {
  received: '2026-12-14T09:12:00+03:00',
  matchingStarted: '2026-12-14T09:40:00+03:00',
  partial: '2026-12-14T16:05:00+03:00',
  question: '2026-12-15T11:20:00+03:00',
  answer: '2026-12-15T11:48:00+03:00',
  invoiced: '2026-12-15T15:30:00+03:00',
  reported: '2026-12-16T10:15:00+03:00',
  paid: '2026-12-17T09:30:00+03:00',
  shipped: '2026-12-24T14:00:00+03:00',
  delivered: '2026-12-25T12:40:00+03:00',
  excluded: '2026-12-25T13:10:00+03:00',
} as const;
type TimelineKey = keyof typeof TIMELINE;
const TIMELINE_ORDER = Object.keys(TIMELINE) as TimelineKey[];

export interface BuildOptions {
  /** Превращает путь из данных (/materials/x.pdf) в URL на текущем хостинге. */
  resolveUrl?: (path: string) => string;
}

export function buildSnapshot(order: OrderDto, scenario: ScenarioId, options: BuildOptions = {}): OrderSnapshot {
  const rule = RULES[scenario];
  const resolveUrl = options.resolveUrl ?? ((p: string) => p);
  const partialIds = new Set(
    order.items.filter((i) => i.status === 'matched').slice(0, PARTIAL_MATCHED_COUNT).map((i) => i.id),
  );

  const items = order.items.map((dto) => toItemView(dto, rule, partialIds));
  const matched = items.filter((i) => i.state === 'matched');
  const matchedTotal = sumKopecks(matched.map((i) => i.offer!.lineTotalKopecks));

  const invoice = rule.invoice
    ? {
        number: order.invoice.number,
        href: resolveUrl(order.invoice.url),
        downloadName: `invoice-${order.invoice.number}.pdf`,
        amountKopecks: matchedTotal,
        itemsCount: matched.length,
        isTraining: order.invoice.isTraining ?? false,
      }
    : null;

  return {
    number: order.number,
    createdAt: TIMELINE.received,
    processing: rule.processing,
    payment: rule.payment,
    items,
    invoice,
    payer: order.payer,
    supplierName: 'ООО Учебный поставщик',
    history: buildHistory(order, items, rule.historyUntil),
    dates: {
      invoicedAt: rule.invoice ? TIMELINE.invoiced : undefined,
      paymentReportedAt: reached(rule.historyUntil, 'reported') ? TIMELINE.reported : undefined,
      paidAt: rule.payment === 'paid' ? TIMELINE.paid : undefined,
      shippedAt: reached(rule.historyUntil, 'shipped') ? TIMELINE.shipped : undefined,
      deliveredAt: reached(rule.historyUntil, 'delivered') ? TIMELINE.delivered : undefined,
    },
    trackingNumber: reached(rule.historyUntil, 'shipped') ? DEMO_TRACKING_NUMBER : undefined,
  };
}

function toItemView(dto: OrderItemDto, rule: ScenarioRule, partialIds: Set<number>): ItemView {
  const base = { id: dto.id, clientName: dto.clientName, quantity: dto.quantity, unit: dto.unit };
  const isMatchedInSource = dto.status === 'matched' && dto.supplierName !== null && dto.unitPriceKopecks !== null;

  let state: ItemView['state'];
  switch (rule.matching) {
    case 'none':
      state = 'queued';
      break;
    case 'partial':
      state = partialIds.has(dto.id) ? 'matched' : 'searching';
      break;
    case 'source':
      state = isMatchedInSource ? 'matched' : 'searching';
      break;
    case 'source-excluding-pending':
      state = isMatchedInSource ? 'matched' : 'excluded';
      break;
  }

  if (state !== 'matched') return { ...base, state, fulfillment: 'none', offer: null };

  return {
    ...base,
    state,
    fulfillment: rule.fulfillment,
    offer: {
      supplierName: dto.supplierName!,
      supplierSku: dto.supplierSku,
      unitPriceKopecks: dto.unitPriceKopecks!,
      // Сумму строки берём из данных, но в тестах сверяем с quantity × price.
      lineTotalKopecks: dto.lineTotalKopecks ?? dto.quantity * dto.unitPriceKopecks!,
      shippingEta: dto.shippingEta,
    },
  };
}

function reached(until: TimelineKey, key: TimelineKey): boolean {
  return TIMELINE_ORDER.indexOf(key) <= TIMELINE_ORDER.indexOf(until);
}

function buildHistory(order: OrderDto, items: ItemView[], until: TimelineKey): HistoryEvent[] {
  const sourceMatched = order.items.filter((i) => i.status === 'matched');
  const sourcePending = order.items.filter((i) => i.status !== 'matched');
  const invoiceAmount = formatRub(sumKopecks(sourceMatched.map((i) => i.lineTotalKopecks ?? 0)));
  const excluded = items.filter((i) => i.state === 'excluded');

  const events: Record<TimelineKey, HistoryEvent> = {
    received: { at: TIMELINE.received, title: 'Заявка получена', details: `${order.totalCount} позиций из вашего списка` },
    matchingStarted: { at: TIMELINE.matchingStarted, title: 'Менеджер начал подбор товаров' },
    partial: { at: TIMELINE.partial, title: `Подобрано ${PARTIAL_MATCHED_COUNT} из ${order.totalCount} позиций`, details: 'Цены видны в списке товаров' },
    question: {
      at: TIMELINE.question,
      title: `Подобрано ${sourceMatched.length} из ${order.totalCount}. Нужен ваш ответ`,
      details: 'Выставить счёт на подобранные позиции, не дожидаясь остальных?',
    },
    answer: { at: TIMELINE.answer, title: `Вы ответили: выставить счёт на ${sourceMatched.length} позиций`, byBuyer: true },
    invoiced: { at: TIMELINE.invoiced, title: `Выставлен счёт ${order.invoice.number}`, details: `${invoiceAmount} за ${sourceMatched.length} позиций` },
    reported: { at: TIMELINE.reported, title: 'Вы сообщили об оплате', byBuyer: true },
    paid: { at: TIMELINE.paid, title: `Оплата ${invoiceAmount} зачислена`, details: 'Поставщик начал комплектацию' },
    shipped: { at: TIMELINE.shipped, title: 'Заказ передан в доставку', details: `Трек-номер ${DEMO_TRACKING_NUMBER}` },
    delivered: { at: TIMELINE.delivered, title: 'Заказ получен' },
    excluded: {
      at: TIMELINE.excluded,
      title: excluded.length ? `Позиция ${excluded.map((i) => i.id).join(', ')} исключена из заявки` : 'Заявка закрыта',
      details: sourcePending.length ? 'Поставщики не смогли её предложить. Согласовано с вами' : undefined,
    },
  };

  return TIMELINE_ORDER.filter((k) => reached(until, k))
    .map((k) => events[k])
    .reverse(); // новые сверху
}
