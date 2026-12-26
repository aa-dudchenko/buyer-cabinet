import type { Actor, Decision, EventPayload, ItemFulfillment, ItemState, Payer, PaymentStatus, ProcessingStatus } from '@bc/shared';
import type { ColumnType, Generated } from 'kysely';

/** Таблицы глазами Kysely. Источник правды — migrations/*.sql, расхождение ловят интеграционные тесты. */
export interface Database {
  sessions: SessionsTable;
  orders: OrdersTable;
  order_items: OrderItemsTable;
  invoices: InvoicesTable;
  order_events: OrderEventsTable;
  commands: CommandsTable;
}

/** jsonb пишем готовой строкой: массив драйвер иначе принял бы за массив PostgreSQL. */
type Json<T> = ColumnType<T, string, string>;
type Timestamp = ColumnType<Date, Date | string, Date | string>;
type NullableTimestamp = ColumnType<Date | null, Date | string | null, Date | string | null>;
/** bigint драйвер отдаёт строкой, чтобы не терять точность. Число из неё делает только `toKopecks`. */
type Kopecks = ColumnType<string, number, number>;
type NullableKopecks = ColumnType<string | null, number | null, number | null>;

interface SessionsTable {
  id: string;
  created_at: Timestamp;
  expires_at: Timestamp;
}
interface OrdersTable {
  id: string;
  session_id: string;
  number: string;
  version: number;
  processing: ProcessingStatus;
  payment: PaymentStatus;
  decision: Decision | null;
  supplier_name: string;
  payer: Json<Payer>;
  tracking_number: string | null;
  created_at: Timestamp;
  invoiced_at: NullableTimestamp;
  payment_reported_at: NullableTimestamp;
  paid_at: NullableTimestamp;
  shipped_at: NullableTimestamp;
  delivered_at: NullableTimestamp;
}
interface OrderItemsTable {
  order_id: string;
  position: number;
  client_name: string;
  quantity: number;
  unit: string;
  state: ItemState;
  fulfillment: ItemFulfillment;
  supplier_name: string | null;
  supplier_sku: string | null;
  unit_price_kopecks: NullableKopecks;
  line_total_kopecks: NullableKopecks;
  shipping_eta: string | null;
}
interface InvoicesTable {
  order_id: string;
  number: string;
  amount_kopecks: Kopecks;
  item_ids: number[];
  issued_at: Timestamp;
  status: Generated<'issued' | 'void'>;
}
interface OrderEventsTable {
  order_id: string;
  seq: number;
  at: Timestamp;
  actor: Actor;
  payload: Json<EventPayload>;
}
interface CommandsTable {
  order_id: string;
  version: number;
  idempotency_key: string;
  request: Json<unknown>;
  at: Timestamp;
}
