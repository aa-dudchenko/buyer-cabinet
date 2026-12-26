import { randomUUID } from 'node:crypto';
import type { OrderEvent, OrderItem, OrderState } from '@bc/shared';
import { sql, type Transaction } from 'kysely';
import { jsonArrayFrom, jsonObjectFrom } from 'kysely/helpers/postgres';
import type { Db } from '../../../platform/db/database';
import { translateDbErrors, violates } from '../../../platform/db/errors';
import type { Database } from '../../../platform/db/schema';
import { AppError } from '../../../platform/errors';
import { VERSION_CONFLICT } from '../application/orderService';
import type { CommandRecord, OrderStore, OrderTransaction } from '../application/ports';
import { toEventColumns, toItemColumns, toOrderColumns, toOrderState } from './mapping';

export function createPgOrderStore(db: Db): OrderStore {
  return {
    find: (sessionId, number, now) =>
      translateDbErrors(async () => {
        const row = await selectOrder(db)
          .innerJoin('sessions as s', 's.id', 'o.session_id')
          .where('s.id', '=', sessionId)
          .where('s.expires_at', '>', now)
          .where('o.number', '=', number)
          .executeTakeFirst();
        return row ? toOrderState(row) : null;
      }),

    transaction: (work) => translateDbErrors(() => db.transaction().execute((trx) => work(orderTransaction(trx)))),

    countLiveSessions: (now, limit) =>
      translateDbErrors(async () => {
        const { live } = await db
          .selectFrom(db.selectFrom('sessions').select('id').where('expires_at', '>', now).limit(limit).as('s'))
          .select(sql<number>`count(*)::int`.as('live'))
          .executeTakeFirstOrThrow();
        return live;
      }),
  };
}

/** Заявка со всем содержимым одним запросом: один запрос — один снимок. */
function selectOrder(db: Db) {
  return db.selectFrom('orders as o').select((eb) => [
    'o.number', 'o.version', 'o.processing', 'o.payment', 'o.decision', 'o.supplier_name', 'o.payer', 'o.tracking_number',
    'o.created_at', 'o.invoiced_at', 'o.payment_reported_at', 'o.paid_at', 'o.shipped_at', 'o.delivered_at',
    jsonArrayFrom(
      eb
        .selectFrom('order_items as i')
        .select(['i.position', 'i.client_name', 'i.quantity', 'i.unit', 'i.state', 'i.fulfillment', 'i.supplier_name', 'i.supplier_sku', 'i.unit_price_kopecks', 'i.line_total_kopecks', 'i.shipping_eta'])
        .whereRef('i.order_id', '=', 'o.id')
        .orderBy('i.position'),
    ).as('items'),
    jsonObjectFrom(
      eb
        .selectFrom('invoices as v')
        .select(['v.number', 'v.amount_kopecks', 'v.item_ids', 'v.issued_at'])
        .whereRef('v.order_id', '=', 'o.id')
        .where('v.status', '=', 'issued'),
    ).as('invoice'),
    jsonArrayFrom(
      eb.selectFrom('order_events as e').select(['e.at', 'e.actor', 'e.payload']).whereRef('e.order_id', '=', 'o.id').orderBy('e.seq'),
    ).as('events'),
  ]);
}

function orderTransaction(trx: Transaction<Database>): OrderTransaction {
  return {
    async lock(sessionId, number, now) {
      // Блокировка и чтение — два запроса намеренно. В одном подзапросы видели бы снимок, сделанный до
      // ожидания блокировки: шапка пришла бы новая, а позиции и история — старые.
      const locked = await trx
        .selectFrom('orders as o')
        .innerJoin('sessions as s', 's.id', 'o.session_id')
        .select('o.id')
        .where('s.id', '=', sessionId)
        .where('s.expires_at', '>', now)
        .where('o.number', '=', number)
        .forUpdate('o')
        .executeTakeFirst();
      if (!locked) return null;
      const row = await selectOrder(trx).where('o.id', '=', locked.id).executeTakeFirstOrThrow();
      return { id: locked.id, state: toOrderState(row) };
    },

    async findRequest(orderId, idempotencyKey) {
      const row = await trx.selectFrom('commands').select('request').where('order_id', '=', orderId).where('idempotency_key', '=', idempotencyKey).executeTakeFirst();
      return row ?? null;
    },

    async create(session, state, command) {
      const orderId = randomUUID();
      await trx.insertInto('sessions').values({ id: session.id, created_at: command.at, expires_at: session.expiresAt }).execute();
      await trx
        .insertInto('orders')
        .values({
          id: orderId,
          session_id: session.id,
          number: state.number,
          supplier_name: state.supplierName,
          payer: JSON.stringify(state.payer),
          created_at: state.createdAt,
          ...toOrderColumns(state),
        })
        .execute();
      await insertCommand(orderId, state.version, command);
      await insertContents(orderId, state);
    },

    async update({ id, state: previous }, next, command) {
      await insertCommand(id, next.version, command);
      await updateOrder(id, next);
      await insertEvents(id, next.events, previous.events.length);
      await upsertItems(id, next.items.filter((item, i) => item !== previous.items[i]));
      if (next.invoice && !previous.invoice) await insertInvoice(id, next.invoice);
      if (!next.invoice && previous.invoice) {
        await trx.updateTable('invoices').set({ status: 'void' }).where('order_id', '=', id).where('status', '=', 'issued').execute();
      }
    },

    async replace({ id }, next, command) {
      await insertCommand(id, next.version, command);
      for (const table of ['order_items', 'invoices', 'order_events'] as const) {
        await trx.deleteFrom(table).where('order_id', '=', id).execute();
      }
      await updateOrder(id, next);
      await insertContents(id, next);
    },
  };

  /** Под блокировкой строки конфликт невозможен. Если он всё же случился, ограничение не даст записать команду дважды. */
  async function insertCommand(orderId: string, version: number, { idempotencyKey, request, at }: CommandRecord) {
    try {
      await trx.insertInto('commands').values({ order_id: orderId, version, idempotency_key: idempotencyKey, request: JSON.stringify(request), at }).execute();
    } catch (e) {
      if (violates(e, 'commands_pkey', 'commands_idempotency_key')) throw new AppError('version_conflict', VERSION_CONFLICT, { cause: e });
      throw e;
    }
  }

  async function updateOrder(orderId: string, state: OrderState) {
    await trx.updateTable('orders').set(toOrderColumns(state)).where('id', '=', orderId).execute();
  }

  async function insertContents(orderId: string, { items, events, invoice }: OrderState) {
    await upsertItems(orderId, items);
    await insertEvents(orderId, events, 0);
    if (invoice) await insertInvoice(orderId, invoice);
  }

  async function upsertItems(orderId: string, items: OrderItem[]) {
    if (items.length === 0) return;
    await trx
      .insertInto('order_items')
      .values(items.map((item) => toItemColumns(orderId, item)))
      .onConflict((oc) =>
        oc.constraint('order_items_pkey').doUpdateSet((eb) => ({
          state: eb.ref('excluded.state'),
          fulfillment: eb.ref('excluded.fulfillment'),
          supplier_name: eb.ref('excluded.supplier_name'),
          supplier_sku: eb.ref('excluded.supplier_sku'),
          unit_price_kopecks: eb.ref('excluded.unit_price_kopecks'),
          line_total_kopecks: eb.ref('excluded.line_total_kopecks'),
          shipping_eta: eb.ref('excluded.shipping_eta'),
        })),
      )
      .execute();
  }

  /** Дописывает события после первых `from`: история только растёт. */
  async function insertEvents(orderId: string, events: OrderEvent[], from: number) {
    const added = events.slice(from);
    if (added.length === 0) return;
    await trx.insertInto('order_events').values(added.map((event, i) => toEventColumns(orderId, from + i + 1, event))).execute();
  }

  async function insertInvoice(orderId: string, { number, amountKopecks, itemIds, issuedAt }: NonNullable<OrderState['invoice']>) {
    await trx.insertInto('invoices').values({ order_id: orderId, number, amount_kopecks: amountKopecks, item_ids: itemIds, issued_at: issuedAt }).execute();
  }
}
