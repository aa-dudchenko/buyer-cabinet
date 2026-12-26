/**
 * Контракт данных заявки — в том виде, в каком его отдаёт учётная система
 * (см. public/data/order-853933.json). Деньги — целые копейки, чтобы не было
 * ошибок округления float.
 */
export interface OrderDto {
  number: string;
  paymentStatus: 'unpaid' | 'paid';
  processedCount: number;
  totalCount: number;
  currency: 'RUB';
  totalKopecks: number;
  payer: PayerDto;
  invoice: InvoiceDto;
  items: OrderItemDto[];
  processingNote?: string;
}

export interface PayerDto {
  name: string;
  inn: string;
  kpp: string;
  address: string;
  email: string;
  isFictional?: boolean;
  note?: string;
}

export interface InvoiceDto {
  number: string;
  filename: string;
  url: string;
  isTraining?: boolean;
  note?: string;
}

export interface OrderItemDto {
  id: number;
  clientName: string;
  supplierName: string | null;
  supplierSku: string | null;
  quantity: number;
  unit: string;
  unitPriceKopecks: number | null;
  lineTotalKopecks: number | null;
  shippingEta: string | null;
  status: 'matched' | 'pending';
}

/* ───────────────────── Модель для интерфейса покупателя ───────────────────── */

/**
 * Статус обработки заявки — что делает с заявкой компания.
 * Отдельно от оплаты: заявка может быть «в комплектации» только после оплаты,
 * но «счёт выставлен» и «ожидает оплаты» — это два разных факта.
 */
export type ProcessingStatus =
  | 'received' // заявка зарегистрирована, подбор не начат
  | 'matching' // менеджер подбирает товары поставщиков
  | 'awaiting_decision' // нужен ответ покупателя, без него работа стоит
  | 'invoiced' // предложение готово, счёт выставлен
  | 'assembling' // оплачено, поставщик комплектует
  | 'shipped' // передано в доставку
  | 'completed' // получено покупателем
  | 'cancelled'; // отменена (терминальный, в демо не показан)

/** Статус оплаты — движение денег, независимо от обработки. */
export type PaymentStatus =
  | 'not_invoiced' // счёта ещё нет — платить нечего
  | 'awaiting_payment' // счёт выставлен, ждём оплату
  | 'verifying' // покупатель сообщил об оплате, ждём зачисления
  | 'paid'; // деньги зачислены

/** Состояние строки заявки глазами покупателя. */
export type ItemState =
  | 'queued' // подбор ещё не начат
  | 'searching' // ищем товар у поставщиков
  | 'matched' // товар подобран, есть цена
  | 'excluded'; // позиция исключена из заявки

/** Отгрузка конкретной строки (только для подобранных и оплаченных). */
export type ItemFulfillment = 'none' | 'assembling' | 'shipped' | 'delivered';

export interface ItemView {
  id: number;
  clientName: string;
  state: ItemState;
  fulfillment: ItemFulfillment;
  quantity: number;
  unit: string;
  /** null, пока товар не подобран: цены нет, а не «0 ₽». */
  offer: {
    supplierName: string;
    supplierSku: string | null;
    unitPriceKopecks: number;
    lineTotalKopecks: number;
    shippingEta: string | null;
  } | null;
}

export type Tone = 'neutral' | 'info' | 'warning' | 'success' | 'danger';

export interface HistoryEvent {
  at: string; // ISO-дата
  title: string;
  details?: string;
  byBuyer?: boolean;
}

export interface InvoiceView {
  number: string;
  href: string;
  downloadName: string;
  amountKopecks: number;
  itemsCount: number;
  isTraining: boolean;
}

export interface OrderSnapshot {
  number: string;
  createdAt: string;
  processing: ProcessingStatus;
  payment: PaymentStatus;
  items: ItemView[];
  invoice: InvoiceView | null;
  payer: PayerDto;
  supplierName: string;
  history: HistoryEvent[];
  /** Даты для текстов статусов (отгрузка, оплата). */
  dates: { invoicedAt?: string; paymentReportedAt?: string; paidAt?: string; shippedAt?: string; deliveredAt?: string };
  trackingNumber?: string;
}
