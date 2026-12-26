import raw from './data/order-853933.json';
import type { Offer, SourceOrder } from './types';

/** Учебные данные задания, без изменений. */
export const sourceOrder: SourceOrder = raw;
export const ORDER_NUMBER = sourceOrder.number;
export const INVOICE_PDF_PATH = sourceOrder.invoice.url;
export const INVOICE_IS_TRAINING = sourceOrder.invoice.isTraining === true;

/** Чего в учебных данных нет: название поставщика взято из PDF счёта, контакты вымышлены. */
const SUPPLIER_BRAND = 'Учебный поставщик';
export const SUPPLIER = {
  brand: SUPPLIER_BRAND,
  legalName: `ООО ${SUPPLIER_BRAND}`,
  manager: { title: 'Менеджер отдела продаж', hours: 'Пн–Пт, 9:00–18:00 по Москве', email: 'sales@example.com', phone: '+7 000 000-00-00' },
} as const;

/** Предложения поставщиков, которые реально есть в данных. Для позиции 10 предложения нет — и цену мы не выдумываем. */
export const sourceOffers: { itemId: number; offer: Offer }[] = sourceOrder.items.flatMap((i) =>
  i.status === 'matched' && i.supplierName !== null && i.unitPriceKopecks !== null && i.lineTotalKopecks !== null
    ? [
        {
          itemId: i.id,
          offer: {
            supplierName: i.supplierName,
            supplierSku: i.supplierSku,
            unitPriceKopecks: i.unitPriceKopecks,
            lineTotalKopecks: i.lineTotalKopecks,
            shippingEta: i.shippingEta,
          },
        },
      ]
    : [],
);
