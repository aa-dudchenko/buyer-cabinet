import raw from './data/order-853933.json';
import type { Offer, SourceOrder } from './types';

/** Учебные данные задания, без изменений. */
export const sourceOrder: SourceOrder = raw;
export const ORDER_NUMBER = sourceOrder.number;
export const SUPPLIER_NAME = 'ООО Учебный поставщик';
export const INVOICE_PDF_PATH = sourceOrder.invoice.url;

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
