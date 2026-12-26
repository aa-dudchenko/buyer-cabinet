import type { Decision, OrderDates, OrderItem, Payer, PaymentStatus, ProcessingStatus } from '@bc/shared';

export type { Payer, PaymentStatus, ProcessingStatus };
export type ItemView = OrderItem;
export type Tone = 'neutral' | 'info' | 'warning' | 'success' | 'danger';

export interface HistoryEvent {
  at: string;
  title: string;
  details?: string;
}

export interface InvoiceView {
  number: string;
  href: string;
  downloadName: string;
  amountKopecks: number;
  itemsCount: number;
  isTraining: boolean;
}

/** Заявка в том виде, в каком её рисуют компоненты. Откуда пришли данные — они не знают. */
export interface OrderSnapshot {
  number: string;
  createdAt: string;
  processing: ProcessingStatus;
  payment: PaymentStatus;
  /** Покупатель сообщил об оплате, но менеджер платежа не нашёл. */
  paymentNotFound: boolean;
  decision: Decision | null;
  items: ItemView[];
  invoice: InvoiceView | null;
  payer: Payer;
  supplierName: string;
  /** Новые события сверху. */
  history: HistoryEvent[];
  dates: OrderDates;
  trackingNumber: string | null;
}
