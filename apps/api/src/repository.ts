import type { EventPayload, OrderEvent, OrderItem, OrderState } from '@bc/shared';
import { ApiError } from './problem';

/** Заявка из базы вместе с тем, что нужно для записи следующей команды. */
export interface StoredOrder {
  id: string;
  state: OrderState;
}

export interface LoadResult {
  order: StoredOrder | null;
  /** Команда с таким ключом идемпотентности уже выполнялась. */
  previous: { request: string } | null;
  rowsWrittenToday: number;
}

export interface CommandMeta {
  idempotencyKey: string;
  request: string;
  now: Date;
}

/** Команда проиграла гонку: такая версия или такой ключ уже записаны. */
export class WriteConflict extends Error {}

interface OrderRow {
  id: string;
  number: string;
  version: number;
  processing: OrderState['processing'];
  payment: OrderState['payment'];
  decision: OrderState['decision'];
  supplier_name: string;
  payer_json: string;
  tracking_number: string | null;
  created_at: string;
  invoiced_at: string | null;
  payment_reported_at: string | null;
  paid_at: string | null;
  shipped_at: string | null;
  delivered_at: string | null;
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
  unit_price_kopecks: number | null;
  line_total_kopecks: number | null;
  shipping_eta: string | null;
}
interface InvoiceRow {
  number: string;
  amount_kopecks: number;
  item_ids_json: string;
  issued_at: string;
}
interface EventRow {
  at: string;
  actor: OrderEvent['actor'];
  payload_json: string;
}

/** Доступ только через живую сессию: условие встроено в каждый запрос, «забыть» проверку нельзя. */
const OWNED = `SELECT o.id FROM orders o JOIN sessions s ON s.id = o.session_id
  WHERE s.id = ?1 AND s.expires_at > ?2 AND o.number = ?3`;

export class OrderRepository {
  private readonly db: D1Database;
  constructor(db: D1Database) {
    this.db = db;
  }

  async load(sessionId: string, number: string, now: Date, idempotencyKey = ''): Promise<LoadResult> {
    const owned = (sql: string, ...extra: string[]) => this.db.prepare(sql).bind(sessionId, now.getTime(), number, ...extra);
    // batch — одна транзакция и один сетевой запрос: части заявки не могут оказаться из разных версий
    const run = () =>
      this.db.batch([
        owned(`SELECT * FROM orders WHERE id = (${OWNED})`),
        owned(`SELECT * FROM order_items WHERE order_id = (${OWNED}) ORDER BY position`),
        owned(`SELECT * FROM invoices WHERE order_id = (${OWNED}) AND status = 'issued'`),
        owned(`SELECT at, actor, payload_json FROM order_events WHERE order_id = (${OWNED}) ORDER BY seq`),
        owned(`SELECT request FROM commands WHERE order_id = (${OWNED}) AND idempotency_key = ?4`, idempotencyKey),
        this.usageQuery(now),
      ]);
    const [orders, items, invoices, events, commands, usage] = await guard(() => run().catch(run)); // чтение безопасно повторить

    const row = orders!.results[0] as OrderRow | undefined;
    return {
      order: row
        ? { id: row.id, state: toState(row, items!.results as ItemRow[], invoices!.results[0] as InvoiceRow | undefined, events!.results as EventRow[]) }
        : null,
      previous: (commands!.results[0] as { request: string } | undefined) ?? null,
      rowsWrittenToday: rowsOf(usage!),
    };
  }

  async rowsWrittenToday(now: Date): Promise<number> {
    return rowsOf(await guard(() => this.usageQuery(now).all()));
  }

  /** Первое действие посетителя: сессия и заявка появляются в базе одной транзакцией. */
  async create(sessionId: string, expiresAt: Date, state: OrderState, meta: CommandMeta): Promise<void> {
    const orderId = crypto.randomUUID();
    await this.write(meta.now, [
      this.db.prepare('INSERT INTO sessions (id, created_at, expires_at) VALUES (?, ?, ?)').bind(sessionId, meta.now.getTime(), expiresAt.getTime()),
      this.db
        .prepare(
          `INSERT INTO orders (id, session_id, number, version, processing, payment, supplier_name, payer_json, created_at)
           VALUES (?, ?, ?, ?, 'received', 'not_invoiced', ?, ?, ?)`,
        )
        .bind(orderId, sessionId, state.number, state.version, state.supplierName, JSON.stringify(state.payer), state.createdAt),
      this.commandInsert(orderId, state.version, meta),
      ...this.contents(orderId, state),
      this.orderUpdate(orderId, state),
    ]);
  }

  /** Результат одной команды: пишем только изменившееся. */
  async update(prev: StoredOrder, next: OrderState, meta: CommandMeta): Promise<void> {
    const changed = next.items.filter((item, i) => item !== prev.state.items[i]);
    const statements = [
      this.commandInsert(prev.id, next.version, meta), // первым: при гонке batch падает здесь
      this.orderUpdate(prev.id, next),
      this.eventsInsert(prev.id, next.events, prev.state.events.length),
    ];
    if (changed.length) statements.push(this.itemsUpsert(prev.id, changed));
    if (next.invoice && !prev.state.invoice) statements.push(this.invoiceInsert(prev.id, next.invoice));
    if (!next.invoice && prev.state.invoice) {
      statements.push(this.db.prepare(`UPDATE invoices SET status = 'void' WHERE order_id = ?`).bind(prev.id));
    }
    await this.write(meta.now, statements);
  }

  /** Демо-сброс в готовое состояние: содержимое заменяется целиком, версия продолжает расти. */
  async replace(prev: StoredOrder, next: OrderState, meta: CommandMeta): Promise<void> {
    await this.write(meta.now, [
      this.commandInsert(prev.id, next.version, meta),
      ...['order_items', 'invoices', 'order_events'].map((t) => this.db.prepare(`DELETE FROM ${t} WHERE order_id = ?`).bind(prev.id)),
      ...this.contents(prev.id, next),
      this.orderUpdate(prev.id, next),
    ]);
  }

  /** Удаляем порциями: один гигантский DELETE упёрся бы в лимит времени запроса D1. */
  async deleteExpired(now: Date, batchSize = 100, maxBatches = 20): Promise<number> {
    let deleted = 0;
    for (let i = 0; i < maxBatches; i++) {
      const { results } = await this.db
        .prepare('DELETE FROM sessions WHERE id IN (SELECT id FROM sessions WHERE expires_at <= ? LIMIT ?) RETURNING id')
        .bind(now.getTime(), batchSize)
        .all();
      deleted += results.length;
      if (results.length < batchSize) break;
    }
    await this.db.prepare(`DELETE FROM daily_usage WHERE day < date(?, '-30 days')`).bind(day(now)).run();
    return deleted;
  }

  /* ─────────────── части записи ─────────────── */

  private contents(orderId: string, state: OrderState) {
    const statements = [this.itemsUpsert(orderId, state.items), this.eventsInsert(orderId, state.events, 0)];
    if (state.invoice) statements.push(this.invoiceInsert(orderId, state.invoice));
    return statements;
  }

  private commandInsert(orderId: string, version: number, meta: CommandMeta) {
    return this.db
      .prepare('INSERT INTO commands (order_id, version, idempotency_key, request, at) VALUES (?, ?, ?, ?, ?)')
      .bind(orderId, version, meta.idempotencyKey, meta.request, meta.now.getTime());
  }

  private orderUpdate(orderId: string, s: OrderState) {
    const d = s.dates;
    return this.db
      .prepare(
        `UPDATE orders SET version = ?, processing = ?, payment = ?, decision = ?, tracking_number = ?,
           invoiced_at = ?, payment_reported_at = ?, paid_at = ?, shipped_at = ?, delivered_at = ? WHERE id = ?`,
      )
      .bind(
        s.version, s.processing, s.payment, s.decision, s.trackingNumber,
        d.invoicedAt ?? null, d.paymentReportedAt ?? null, d.paidAt ?? null, d.shippedAt ?? null, d.deliveredAt ?? null, orderId,
      );
  }

  /** Строки едут одним JSON-параметром: у D1 предел 100 параметров на запрос, 10 позиций его уже превышают. */
  private itemsUpsert(orderId: string, items: OrderItem[]) {
    return this.db
      .prepare(
        `INSERT INTO order_items (order_id, position, client_name, quantity, unit, state, fulfillment,
           supplier_name, supplier_sku, unit_price_kopecks, line_total_kopecks, shipping_eta)
         SELECT ?1, value ->> 'id', value ->> 'clientName', value ->> 'quantity', value ->> 'unit', value ->> 'state', value ->> 'fulfillment',
           value ->> '$.offer.supplierName', value ->> '$.offer.supplierSku', value ->> '$.offer.unitPriceKopecks',
           value ->> '$.offer.lineTotalKopecks', value ->> '$.offer.shippingEta'
         FROM json_each(?2) WHERE true
         ON CONFLICT (order_id, position) DO UPDATE SET state = excluded.state, fulfillment = excluded.fulfillment,
           supplier_name = excluded.supplier_name, supplier_sku = excluded.supplier_sku,
           unit_price_kopecks = excluded.unit_price_kopecks, line_total_kopecks = excluded.line_total_kopecks,
           shipping_eta = excluded.shipping_eta`,
      )
      .bind(orderId, JSON.stringify(items));
  }

  private eventsInsert(orderId: string, events: OrderEvent[], from: number) {
    const rows = events.slice(from).map(({ at, actor, ...payload }, i) => ({ seq: from + i + 1, at, actor, payload }));
    return this.db
      .prepare(
        `INSERT INTO order_events (order_id, seq, at, actor, payload_json)
         SELECT ?1, value ->> 'seq', value ->> 'at', value ->> 'actor', value -> 'payload' FROM json_each(?2)`,
      )
      .bind(orderId, JSON.stringify(rows));
  }

  private invoiceInsert(orderId: string, invoice: NonNullable<OrderState['invoice']>) {
    return this.db
      .prepare('INSERT INTO invoices (order_id, number, amount_kopecks, item_ids_json, issued_at) VALUES (?, ?, ?, ?, ?)')
      .bind(orderId, invoice.number, invoice.amountKopecks, JSON.stringify(invoice.itemIds), invoice.issuedAt);
  }

  private usageQuery(now: Date) {
    return this.db.prepare('SELECT rows_written FROM daily_usage WHERE day = ?').bind(day(now));
  }

  private async write(now: Date, statements: D1PreparedStatement[]) {
    let results: D1Result[];
    try {
      results = await this.db.batch(statements);
    } catch (e) {
      if (/UNIQUE constraint failed: commands\./.test(String(e))) throw new WriteConflict();
      throw new ApiError('unavailable', 'База данных временно недоступна', { cause: e });
    }
    // счётчик расхода — вне транзакции: его сбой не должен отменять уже выполненную команду
    const rows = results.reduce((sum, r) => sum + (r.meta.rows_written ?? 0), 0) + 1;
    await this.db
      .prepare('INSERT INTO daily_usage (day, rows_written) VALUES (?1, ?2) ON CONFLICT (day) DO UPDATE SET rows_written = rows_written + ?2')
      .bind(day(now), rows)
      .run()
      .catch((e: unknown) => console.warn(JSON.stringify({ level: 'warn', msg: 'usage counter failed', error: String(e) })));
  }
}

const day = (d: Date) => d.toISOString().slice(0, 10);
const rowsOf = (r: D1Result) => (r.results[0] as { rows_written: number } | undefined)?.rows_written ?? 0;

async function guard<T>(run: () => Promise<T>): Promise<T> {
  try {
    return await run();
  } catch (e) {
    throw new ApiError('unavailable', 'База данных временно недоступна', { cause: e });
  }
}

function toState(o: OrderRow, items: ItemRow[], invoice: InvoiceRow | undefined, events: EventRow[]): OrderState {
  return {
    number: o.number,
    version: o.version,
    createdAt: o.created_at,
    processing: o.processing,
    payment: o.payment,
    decision: o.decision,
    items: items.map((i) => ({
      id: i.position,
      clientName: i.client_name,
      state: i.state,
      fulfillment: i.fulfillment,
      quantity: i.quantity,
      unit: i.unit,
      offer:
        i.supplier_name === null || i.unit_price_kopecks === null || i.line_total_kopecks === null
          ? null
          : {
              supplierName: i.supplier_name,
              supplierSku: i.supplier_sku,
              unitPriceKopecks: i.unit_price_kopecks,
              lineTotalKopecks: i.line_total_kopecks,
              shippingEta: i.shipping_eta,
            },
    })),
    invoice: invoice
      ? { number: invoice.number, amountKopecks: invoice.amount_kopecks, itemIds: JSON.parse(invoice.item_ids_json) as number[], issuedAt: invoice.issued_at }
      : null,
    payer: JSON.parse(o.payer_json) as OrderState['payer'],
    supplierName: o.supplier_name,
    dates: {
      ...(o.invoiced_at && { invoicedAt: o.invoiced_at }),
      ...(o.payment_reported_at && { paymentReportedAt: o.payment_reported_at }),
      ...(o.paid_at && { paidAt: o.paid_at }),
      ...(o.shipped_at && { shippedAt: o.shipped_at }),
      ...(o.delivered_at && { deliveredAt: o.delivered_at }),
    },
    trackingNumber: o.tracking_number,
    events: events.map((e) => ({ ...(JSON.parse(e.payload_json) as EventPayload), at: e.at, actor: e.actor })),
  };
}
