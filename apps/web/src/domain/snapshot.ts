import { INVOICE_IS_TRAINING, formatIdRanges, formatRub, positions, type OrderEvent, type OrderState } from '@bc/shared';
import type { HistoryEvent, OrderSnapshot } from './types';

/** Состояние заявки (ответ API) → модель для компонентов. */
export function toSnapshot(s: OrderState, invoiceHref: (invoiceNumber: string) => string): OrderSnapshot {
  return {
    number: s.number,
    createdAt: s.createdAt,
    processing: s.processing,
    payment: s.payment,
    paymentNotFound: s.payment === 'awaiting_payment' && s.events.some((e) => e.type === 'payment_not_found'),
    decision: s.decision,
    items: s.items,
    invoice: s.invoice && {
      number: s.invoice.number,
      href: invoiceHref(s.invoice.number),
      downloadName: `invoice-${s.invoice.number}.pdf`,
      amountKopecks: s.invoice.amountKopecks,
      itemsCount: s.invoice.itemIds.length,
      isTraining: INVOICE_IS_TRAINING,
    },
    payer: s.payer,
    supplierName: s.supplierName,
    history: s.events.map((e) => ({ at: e.at, ...eventText(e) })).reverse(),
    dates: s.dates,
    trackingNumber: s.trackingNumber,
  };
}

function eventText(e: OrderEvent): Omit<HistoryEvent, 'at'> {
  switch (e.type) {
    case 'order_received':
      return { title: 'Заявка получена', details: `${positions(e.itemsCount)} из вашего списка` };
    case 'matching_started':
      return { title: 'Менеджер начал подбор товаров' };
    case 'items_matched':
      return { title: `Подобрано ${e.matched} из ${e.total} позиций`, details: 'Цены видны в списке товаров' };
    case 'decision_requested':
      return { title: 'Нужен ваш ответ', details: `Выставить счёт на ${positions(e.matched)}, не дожидаясь остальных?` };
    case 'decision_answered':
      return e.answer === 'invoice_now'
        ? { title: `Вы ответили: выставить счёт на ${positions(e.matched)}` }
        : { title: 'Вы ответили: дождаться всех позиций' };
    case 'invoice_issued':
      return { title: `Выставлен счёт ${e.number}`, details: `${formatRub(e.amountKopecks)} за ${positions(e.itemsCount)}` };
    case 'payment_reported':
      return { title: 'Вы сообщили об оплате' };
    case 'payment_confirmed':
      return { title: `Оплата ${formatRub(e.amountKopecks)} зачислена`, details: 'Поставщик начал комплектацию' };
    case 'payment_not_found':
      return { title: 'Платёж не найден', details: 'Счёт действует, снова ждём оплату' };
    case 'items_excluded':
      return {
        title: `${e.itemIds.length === 1 ? 'Позиция' : 'Позиции'} ${formatIdRanges(e.itemIds)} ${e.itemIds.length === 1 ? 'исключена' : 'исключены'} из заявки`,
        details: 'Поставщики не смогли предложить товар',
      };
    case 'shipped':
      return { title: 'Заказ передан в доставку', details: `Трек-номер ${e.trackingNumber}` };
    case 'delivered':
      return { title: 'Заказ получен' };
    case 'cancelled':
      return { title: 'Заявка отменена' };
  }
}
