import { sumKopecks } from './money';
import type { Actor, Decision, EventPayload, Offer, OrderItem, OrderState, Payer } from './types';

/**
 * Машина состояний заявки: чистая функция «состояние + команда → новое состояние».
 * Ни сети, ни базы, ни часов — поэтому одни и те же правила работают на сервере
 * (источник правды) и в браузере, когда сервер недоступен.
 */
export type Command =
  // покупатель
  | { type: 'answer_decision'; answer: Decision }
  | { type: 'report_payment' }
  // менеджер / учётная система
  | { type: 'start_matching' }
  | { type: 'match_items'; offers: { itemId: number; offer: Offer }[] }
  | { type: 'request_decision' }
  | { type: 'exclude_items'; itemIds: number[] }
  | { type: 'issue_invoice' }
  | { type: 'confirm_payment' }
  | { type: 'reject_payment' }
  | { type: 'ship'; trackingNumber: string }
  | { type: 'deliver' }
  | { type: 'cancel' };

export type CommandType = Command['type'];

/** Кто какую команду может отдать. Проверяется в ядре, а не только в маршрутах API. */
const BUYER_COMMANDS: ReadonlySet<CommandType> = new Set(['answer_decision', 'report_payment']);

export type DomainErrorCode = 'forbidden_command' | 'invalid_transition' | 'invalid_command';

export class DomainError extends Error {
  readonly code: DomainErrorCode;
  constructor(code: DomainErrorCode, message: string) {
    super(message);
    this.name = 'DomainError';
    this.code = code;
  }
}

export interface CommandContext {
  actor: 'buyer' | 'manager';
  now: string;
}

const isOpen = (i: OrderItem) => i.state === 'queued' || i.state === 'searching';
const openItems = (s: OrderState) => s.items.filter(isOpen);
const matchedItems = (s: OrderState) => s.items.filter((i) => i.state === 'matched');

export interface NewOrder {
  number: string;
  payer: Payer;
  supplierName: string;
  items: Pick<OrderItem, 'id' | 'clientName' | 'quantity' | 'unit'>[];
}

export function createOrder(input: NewOrder, now: string): OrderState {
  return {
    number: input.number,
    version: 1,
    createdAt: now,
    processing: 'received',
    payment: 'not_invoiced',
    decision: null,
    items: input.items.map((i) => ({ ...i, state: 'queued', fulfillment: 'none', offer: null })),
    invoice: null,
    payer: input.payer,
    supplierName: input.supplierName,
    dates: {},
    trackingNumber: null,
    events: [{ type: 'order_received', itemsCount: input.items.length, at: now, actor: 'system' }],
  };
}

/** Применяет команду. Недопустимый переход — DomainError, исходное состояние не меняется. */
export function decide(state: OrderState, command: Command, ctx: CommandContext): OrderState {
  if (BUYER_COMMANDS.has(command.type) !== (ctx.actor === 'buyer')) {
    throw new DomainError('forbidden_command', `Команда ${command.type} недоступна для роли ${ctx.actor}`);
  }

  const next: OrderState = { ...state, version: state.version + 1, dates: { ...state.dates }, events: [...state.events] };
  const log = (payload: EventPayload, actor: Actor = ctx.actor) => next.events.push({ ...payload, at: ctx.now, actor });
  const allow = (...from: OrderState['processing'][]) => {
    if (!from.includes(state.processing)) {
      throw new DomainError('invalid_transition', `Команда ${command.type} недопустима в статусе ${state.processing}`);
    }
  };
  const require = (condition: boolean, why: string) => {
    if (!condition) throw new DomainError('invalid_transition', why);
  };

  const issueInvoice = (actor: Actor) => {
    const lines = matchedItems(next);
    require(lines.length > 0, 'Нет подобранных позиций — счёт выставлять не на что');
    const amountKopecks = sumKopecks(lines.map((i) => i.offer!.lineTotalKopecks));
    next.invoice = { number: `DEMO-${state.number}`, amountKopecks, itemIds: lines.map((i) => i.id), issuedAt: ctx.now };
    next.processing = 'invoiced';
    next.payment = 'awaiting_payment';
    next.dates.invoicedAt = ctx.now;
    log({ type: 'invoice_issued', number: next.invoice.number, amountKopecks, itemsCount: lines.length }, actor);
  };

  switch (command.type) {
    case 'start_matching':
      allow('received');
      next.processing = 'matching';
      next.items = state.items.map((i) => (i.state === 'queued' ? { ...i, state: 'searching' } : i));
      log({ type: 'matching_started' });
      return next;

    case 'match_items': {
      allow('matching');
      const offers = new Map(command.offers.map((o) => [o.itemId, o.offer]));
      if (offers.size === 0 || offers.size !== command.offers.length) {
        throw new DomainError('invalid_command', 'Список предложений пуст или содержит повторы');
      }
      for (const [itemId, offer] of offers) {
        const item = state.items.find((i) => i.id === itemId);
        if (item?.state !== 'searching') throw new DomainError('invalid_command', `Позиция ${itemId} не находится в подборе`);
        if (!Number.isInteger(offer.unitPriceKopecks) || offer.unitPriceKopecks <= 0) {
          throw new DomainError('invalid_command', `Позиция ${itemId}: цена должна быть положительной и в целых копейках`);
        }
        if (offer.lineTotalKopecks !== item.quantity * offer.unitPriceKopecks) {
          throw new DomainError('invalid_command', `Позиция ${itemId}: сумма не равна количеству × цене`);
        }
      }
      next.items = state.items.map((i) => {
        const offer = offers.get(i.id);
        return offer ? { ...i, state: 'matched', offer } : i;
      });
      log({ type: 'items_matched', matched: matchedItems(next).length, total: next.items.length });
      return next;
    }

    case 'request_decision':
      allow('matching');
      require(state.decision === null, 'Покупатель уже ответил на этот вопрос');
      require(matchedItems(state).length > 0, 'Пока нечего предложить: ни одна позиция не подобрана');
      require(openItems(state).length > 0, 'Все позиции закрыты — вопрос не нужен, можно выставлять счёт');
      next.processing = 'awaiting_decision';
      log({ type: 'decision_requested', matched: matchedItems(state).length, total: state.items.length });
      return next;

    case 'answer_decision':
      // «дождаться всех» можно передумать, пока счёт не выставлен
      if (!(command.answer === 'invoice_now' && state.processing === 'matching' && state.decision === 'wait_all')) {
        allow('awaiting_decision');
      }
      next.decision = command.answer;
      log({ type: 'decision_answered', answer: command.answer, matched: matchedItems(state).length });
      if (command.answer === 'invoice_now') issueInvoice('system');
      else next.processing = 'matching';
      return next;

    case 'exclude_items': {
      allow('matching', 'awaiting_decision', 'invoiced', 'assembling', 'shipped');
      const ids = new Set(command.itemIds);
      if (ids.size === 0) throw new DomainError('invalid_command', 'Не указаны позиции');
      for (const id of ids) {
        const item = state.items.find((i) => i.id === id);
        if (!item || !isOpen(item)) throw new DomainError('invalid_command', `Позицию ${id} нельзя исключить`);
      }
      require(state.items.some((i) => !ids.has(i.id) && i.state !== 'excluded'), 'Нельзя исключить все позиции — отмените заявку');
      next.items = state.items.map((i) => (ids.has(i.id) ? { ...i, state: 'excluded' } : i));
      // ждать больше нечего — вопрос покупателю снимается
      if (state.processing === 'awaiting_decision' && openItems(next).length === 0) next.processing = 'matching';
      log({ type: 'items_excluded', itemIds: [...ids].sort((a, b) => a - b) });
      return next;
    }

    case 'issue_invoice':
      allow('matching');
      require(openItems(state).length === 0, 'Есть неподобранные позиции: сначала спросите покупателя');
      issueInvoice(ctx.actor);
      return next;

    case 'report_payment':
      allow('invoiced');
      require(state.payment === 'awaiting_payment', 'Об оплате уже сообщили');
      next.payment = 'verifying';
      next.dates.paymentReportedAt = ctx.now;
      log({ type: 'payment_reported' });
      return next;

    case 'confirm_payment':
      // платёж может прийти и без уведомления от покупателя
      allow('invoiced');
      next.payment = 'paid';
      next.processing = 'assembling';
      next.dates.paidAt = ctx.now;
      next.items = setFulfillment(state, 'assembling');
      log({ type: 'payment_confirmed', amountKopecks: state.invoice!.amountKopecks });
      return next;

    case 'reject_payment':
      // платёж не нашли или о нём сообщили по ошибке: снова ждём оплату по тому же счёту
      allow('invoiced');
      require(state.payment === 'verifying', 'Покупатель не сообщал об оплате');
      next.payment = 'awaiting_payment';
      delete next.dates.paymentReportedAt;
      log({ type: 'payment_not_found' });
      return next;

    case 'ship':
      allow('assembling');
      next.processing = 'shipped';
      next.trackingNumber = command.trackingNumber;
      next.dates.shippedAt = ctx.now;
      next.items = setFulfillment(state, 'shipped');
      log({ type: 'shipped', trackingNumber: command.trackingNumber });
      return next;

    case 'deliver':
      allow('shipped');
      require(openItems(state).length === 0, 'Заявку нельзя закрыть, пока есть позиции в подборе');
      next.processing = 'completed';
      next.dates.deliveredAt = ctx.now;
      next.items = setFulfillment(state, 'delivered');
      log({ type: 'delivered' });
      return next;

    case 'cancel':
      allow('received', 'matching', 'awaiting_decision', 'invoiced');
      require(state.payment !== 'verifying', 'Покупатель сообщил об оплате — сначала проверьте платёж');
      next.processing = 'cancelled';
      next.payment = 'not_invoiced';
      next.invoice = null; // счёт отозван, платить по нему нельзя
      log({ type: 'cancelled' });
      return next;
  }
}

function setFulfillment(state: OrderState, fulfillment: OrderItem['fulfillment']): OrderItem[] {
  const invoiced = new Set(state.invoice!.itemIds);
  return state.items.map((i) => (invoiced.has(i.id) ? { ...i, fulfillment } : i));
}

/** Проверка без выполнения: годится, чтобы решить, какие кнопки показать. */
export function canDecide(state: OrderState, command: Command, actor: CommandContext['actor']): boolean {
  try {
    decide(state, command, { actor, now: state.createdAt });
    return true;
  } catch (e) {
    if (e instanceof DomainError) return false;
    throw e;
  }
}
