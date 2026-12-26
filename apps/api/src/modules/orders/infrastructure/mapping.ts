import type { Decision, EventPayload, OrderDates, OrderEvent, OrderItem, OrderState, Payer } from '@bc/shared';

/** Строка заявки вместе с содержимым: вложенные части PostgreSQL собрал в JSON, поэтому время в них — текст. */
export interface OrderRow {
  number: string;
  version: number;
  processing: OrderState['processing'];
  payment: OrderState['payment'];
  decision: Decision | null;
  supplier_name: string;
  payer: Payer;
  tracking_number: string | null;
  created_at: Date;
  invoiced_at: Date | null;
  payment_reported_at: Date | null;
  paid_at: Date | null;
  shipped_at: Date | null;
  delivered_at: Date | null;
  items: ItemRow[];
  invoice: InvoiceRow | null;
  events: EventRow[];
}
interface ItemRow {
  position: number;
  client_name: string;
  quantity: number;
  unit: string;
  state: OrderItem['state'];
  fulfillment: OrderItem['fulfillment'];
  supplier_name: string | null;
  supplier_sku: string | null;
  unit_price_kopecks: string | number | null;
  line_total_kopecks: string | number | null;
  shipping_eta: string | null;
}
interface InvoiceRow {
  number: string;
  amount_kopecks: string | number;
  item_ids: number[];
  issued_at: string | Date;
}
interface EventRow {
  at: string | Date;
  actor: OrderEvent['actor'];
  payload: EventPayload;
}

/** Единственное место, где bigint из базы становится числом: сумма, не представимая точно, — ошибка, а не округление. */
export function toKopecks(value: string | number): number {
  const kopecks = Number(value);
  if (value === '' || !Number.isSafeInteger(kopecks)) throw new RangeError('Сумма из базы не помещается в целое число без потери точности');
  return kopecks;
}

const toIso = (value: string | Date) => new Date(value).toISOString();

function toItem(row: ItemRow): OrderItem {
  const { supplier_name, unit_price_kopecks, line_total_kopecks } = row;
  return {
    id: row.position,
    clientName: row.client_name,
    state: row.state,
    fulfillment: row.fulfillment,
    quantity: row.quantity,
    unit: row.unit,
    offer:
      supplier_name === null || unit_price_kopecks === null || line_total_kopecks === null
        ? null
        : {
            supplierName: supplier_name,
            supplierSku: row.supplier_sku,
            unitPriceKopecks: toKopecks(unit_price_kopecks),
            lineTotalKopecks: toKopecks(line_total_kopecks),
            shippingEta: row.shipping_eta,
          },
  };
}

function toDates(row: OrderRow): OrderDates {
  return {
    ...(row.invoiced_at && { invoicedAt: toIso(row.invoiced_at) }),
    ...(row.payment_reported_at && { paymentReportedAt: toIso(row.payment_reported_at) }),
    ...(row.paid_at && { paidAt: toIso(row.paid_at) }),
    ...(row.shipped_at && { shippedAt: toIso(row.shipped_at) }),
    ...(row.delivered_at && { deliveredAt: toIso(row.delivered_at) }),
  };
}

export function toOrderState(row: OrderRow): OrderState {
  return {
    number: row.number,
    version: row.version,
    createdAt: toIso(row.created_at),
    processing: row.processing,
    payment: row.payment,
    decision: row.decision,
    items: row.items.map(toItem),
    invoice: row.invoice && {
      number: row.invoice.number,
      amountKopecks: toKopecks(row.invoice.amount_kopecks),
      itemIds: row.invoice.item_ids,
      issuedAt: toIso(row.invoice.issued_at),
    },
    payer: row.payer,
    supplierName: row.supplier_name,
    dates: toDates(row),
    trackingNumber: row.tracking_number,
    events: row.events.map((e) => ({ ...e.payload, at: toIso(e.at), actor: e.actor })),
  };
}

/** Изменяемые поля шапки заявки. */
export const toOrderColumns = ({ version, processing, payment, decision, trackingNumber, dates }: OrderState) => ({
  version,
  processing,
  payment,
  decision,
  tracking_number: trackingNumber,
  invoiced_at: dates.invoicedAt ?? null,
  payment_reported_at: dates.paymentReportedAt ?? null,
  paid_at: dates.paidAt ?? null,
  shipped_at: dates.shippedAt ?? null,
  delivered_at: dates.deliveredAt ?? null,
});

export const toItemColumns = (orderId: string, { id, clientName, quantity, unit, state, fulfillment, offer }: OrderItem) => ({
  order_id: orderId,
  position: id,
  client_name: clientName,
  quantity,
  unit,
  state,
  fulfillment,
  supplier_name: offer?.supplierName ?? null,
  supplier_sku: offer?.supplierSku ?? null,
  unit_price_kopecks: offer?.unitPriceKopecks ?? null,
  line_total_kopecks: offer?.lineTotalKopecks ?? null,
  shipping_eta: offer?.shippingEta ?? null,
});

export const toEventColumns = (orderId: string, seq: number, { at, actor, ...payload }: OrderEvent) => ({
  order_id: orderId,
  seq,
  at,
  actor,
  payload: JSON.stringify(payload),
});
