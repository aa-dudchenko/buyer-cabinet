/**
 * Учебные данные — в том виде, в каком их отдаёт учётная система (data/order-853933.json).
 * Деньги везде — целые копейки, чтобы не было ошибок округления float.
 */
export interface SourceOrder {
  number: string;
  paymentStatus: string;
  processedCount: number;
  totalCount: number;
  currency: string;
  totalKopecks: number;
  payer: Payer;
  invoice: { number: string; filename: string; url: string; isTraining?: boolean; note?: string };
  items: SourceItem[];
  processingNote?: string;
}

export interface SourceItem {
  id: number;
  clientName: string;
  supplierName: string | null;
  supplierSku: string | null;
  quantity: number;
  unit: string;
  unitPriceKopecks: number | null;
  lineTotalKopecks: number | null;
  shippingEta: string | null;
  status: string;
}

export interface Payer {
  name: string;
  inn: string;
  kpp: string;
  address: string;
  email: string;
  isFictional?: boolean;
  note?: string;
}

/* ───────────────────────────── Статусы ───────────────────────────── */

/**
 * Статус обработки заявки — что делает с заявкой компания.
 * Отдельно от оплаты: «счёт выставлен» и «ожидает оплаты» — два разных факта.
 */
export const PROCESSING_STATUSES = [
  'received', // заявка зарегистрирована, подбор не начат
  'matching', // менеджер подбирает товары поставщиков
  'awaiting_decision', // нужен ответ покупателя, без него работа стоит
  'invoiced', // предложение готово, счёт выставлен
  'assembling', // оплачено, поставщик комплектует
  'shipped', // передано в доставку
  'completed', // получено покупателем
  'cancelled', // отменена до оплаты (терминальный)
] as const;
export type ProcessingStatus = (typeof PROCESSING_STATUSES)[number];

/** Статус оплаты — движение денег, независимо от обработки. */
export const PAYMENT_STATUSES = [
  'not_invoiced', // действующего счёта нет — платить нечего
  'awaiting_payment', // счёт выставлен, ждём оплату
  'verifying', // покупатель сообщил об оплате, ждём зачисления
  'paid', // деньги зачислены
] as const;
export type PaymentStatus = (typeof PAYMENT_STATUSES)[number];

/** Состояние строки заявки глазами покупателя. */
export type ItemState =
  | 'queued' // подбор ещё не начат
  | 'searching' // ищем товар у поставщиков
  | 'matched' // товар подобран, есть цена
  | 'excluded'; // позиция исключена из заявки

/** Отгрузка конкретной строки (только для подобранных и оплаченных). */
export type ItemFulfillment = 'none' | 'assembling' | 'shipped' | 'delivered';

export interface Offer {
  supplierName: string;
  supplierSku: string | null;
  unitPriceKopecks: number;
  lineTotalKopecks: number;
  shippingEta: string | null;
}

export interface OrderItem {
  id: number;
  clientName: string;
  state: ItemState;
  fulfillment: ItemFulfillment;
  quantity: number;
  unit: string;
  /** null, пока товар не подобран: цены нет, а не «0 ₽». */
  offer: Offer | null;
}

/** Выставленный счёт неизменяем: состав и сумма фиксируются в момент выставления. */
export interface Invoice {
  number: string;
  amountKopecks: number;
  itemIds: number[];
  issuedAt: string;
}

export type Decision = 'invoice_now' | 'wait_all';

export interface OrderDates {
  invoicedAt?: string;
  paymentReportedAt?: string;
  paidAt?: string;
  shippedAt?: string;
  deliveredAt?: string;
}

/* ───────────────────────────── События ───────────────────────────── */

export type Actor = 'buyer' | 'manager' | 'system';

/** Факты, из которых складывается «История заявки». Тексты для людей — в интерфейсе. */
export type EventPayload =
  | { type: 'order_received'; itemsCount: number }
  | { type: 'matching_started' }
  | { type: 'items_matched'; matched: number; total: number }
  | { type: 'decision_requested'; matched: number; total: number }
  | { type: 'decision_answered'; answer: Decision; matched: number }
  | { type: 'invoice_issued'; number: string; amountKopecks: number; itemsCount: number }
  | { type: 'payment_reported' }
  | { type: 'payment_confirmed'; amountKopecks: number }
  | { type: 'items_excluded'; itemIds: number[] }
  | { type: 'shipped'; trackingNumber: string }
  | { type: 'delivered' }
  | { type: 'cancelled' };

export type OrderEvent = EventPayload & { at: string; actor: Actor };

/** Заявка целиком: это же — ответ API. Интерфейс строит из неё всё остальное. */
export interface OrderState {
  number: string;
  /** Растёт на 1 с каждой командой; по ней ловим действия на устаревшем экране. */
  version: number;
  createdAt: string;
  processing: ProcessingStatus;
  payment: PaymentStatus;
  decision: Decision | null;
  items: OrderItem[];
  invoice: Invoice | null;
  payer: Payer;
  supplierName: string;
  dates: OrderDates;
  trackingNumber: string | null;
  /** По возрастанию времени. */
  events: OrderEvent[];
}
