import { isDeepStrictEqual } from 'node:util';
import {
  DomainError,
  ORDER_NUMBER,
  SOURCE_SCENARIO,
  buildScenario,
  decide,
  demoCommand,
  type Command,
  type DemoActionId,
  type OrderState,
  type ScenarioId,
} from '@bc/shared';
import { AppError } from '../../../platform/errors';
import type { Clock, CommandRecord, InvoiceFiles, OrderStore, OrderTransaction } from './ports';
import { withUtcTimestamps } from './timestamps';

export type Operation =
  | { kind: 'buyer'; command: Command; expectedVersion: number }
  | { kind: 'demo_action'; action: DemoActionId; expectedVersion: number }
  | { kind: 'demo_scenario'; scenario: ScenarioId };

/** Больше стольких действий одна демо-заявка не принимает: журнал команд не растёт бесконечно. */
export const MAX_VERSION = 500;

export interface OrderServiceDeps {
  store: OrderStore;
  invoiceFiles: InvoiceFiles;
  clock: Clock;
  sessionTtlMs: number;
  maxLiveSessions: number;
}

export interface ExecuteInput {
  sessionId: string | null;
  number: string;
  operation: Operation;
  idempotencyKey: string;
  /** Вызывается, только если своей копии у посетителя ещё нет. Возвращает id новой сессии. */
  openSession: () => Promise<string>;
}

export interface ExecuteResult {
  order: OrderState;
  replayed: boolean;
}

export type OrderService = ReturnType<typeof createOrderService>;

export function createOrderService({ store, invoiceFiles, clock, sessionTtlMs, maxLiveSessions }: OrderServiceDeps) {
  /** Без сессии базу не трогаем вовсе: страница открывается, даже когда PostgreSQL недоступен. */
  async function view(sessionId: string | null, number: string): Promise<OrderState> {
    assertKnownOrder(number);
    const own = sessionId === null ? null : await store.find(sessionId, number, clock());
    return own ?? sampleOrder();
  }

  async function execute(input: ExecuteInput): Promise<ExecuteResult> {
    assertKnownOrder(input.number);
    const { sessionId } = input;
    const own = sessionId === null ? null : await store.transaction((tx) => executeOnOwnCopy(tx, sessionId, input));
    return own ?? createOwnCopy(input);
  }

  async function executeOnOwnCopy(tx: OrderTransaction, sessionId: string, { number, operation, idempotencyKey }: ExecuteInput): Promise<ExecuteResult | null> {
    const now = clock();
    const current = await tx.lock(sessionId, number, now);
    if (!current) return null;

    // повтор — раньше проверки версии: после успешной команды версия у него всегда устаревшая
    const done = await tx.findRequest(current.id, idempotencyKey);
    if (done) {
      if (!isDeepStrictEqual(done.request, operation)) {
        throw new AppError('idempotency_mismatch', 'Idempotency-Key уже использован для другого запроса');
      }
      return { order: current.state, replayed: true };
    }

    const order = apply(current.state, operation, now);
    const command: CommandRecord = { idempotencyKey, request: operation, at: now };
    if (operation.kind === 'demo_scenario') await tx.replace(current, order, command);
    else await tx.update(current, order, command);
    return { order, replayed: false };
  }

  /** Первое действие посетителя: появляются сессия и личная копия заявки. */
  async function createOwnCopy({ operation, idempotencyKey, openSession }: ExecuteInput): Promise<ExecuteResult> {
    const now = clock();
    const order = apply(sampleOrder(), operation, now);
    // Предел приблизительный: одновременные запросы могут превысить его на единицы. Проверяется раньше
    // лимита новых сессий: по demo_capacity фронтенд уходит в браузерный режим, по rate_limited — нет.
    if ((await store.countLiveSessions(now, maxLiveSessions)) >= maxLiveSessions) {
      throw new AppError('demo_capacity', 'Демо-сервер заполнен');
    }
    const session = { id: await openSession(), expiresAt: new Date(now.getTime() + sessionTtlMs) };
    await store.transaction((tx) => tx.create(session, order, { idempotencyKey, request: operation, at: now }));
    return { order, replayed: false };
  }

  async function invoicePdf(sessionId: string | null, number: string, invoiceNumber: string): Promise<{ number: string; content: Buffer }> {
    const { invoice } = await view(sessionId, number);
    if (invoice?.number !== invoiceNumber) throw new AppError('not_found', 'Счёт не найден или отозван');
    return { number: invoice.number, content: await invoiceFiles.read() };
  }

  return { view, execute, invoicePdf };
}

function apply(current: OrderState, operation: Operation, now: Date): OrderState {
  if (current.version >= MAX_VERSION) throw new AppError('rate_limited', 'Слишком много действий в одной демо-сессии');
  if (operation.kind === 'demo_scenario') {
    return withUtcTimestamps({ ...buildScenario(operation.scenario), version: current.version + 1 });
  }
  if (operation.expectedVersion !== current.version) throw new AppError('version_conflict', VERSION_CONFLICT);

  const command = operation.kind === 'buyer' ? operation.command : demoCommand(current, operation.action);
  if (!command) throw new AppError('invalid_transition', 'Это действие сейчас недоступно');
  try {
    return decide(current, command, { actor: operation.kind === 'buyer' ? 'buyer' : 'manager', now: now.toISOString() });
  } catch (e) {
    if (e instanceof DomainError) throw new AppError('invalid_transition', e.message, { cause: e });
    throw e;
  }
}

export const VERSION_CONFLICT = 'Заявка изменилась с момента загрузки страницы';

const sampleOrder = () => withUtcTimestamps(buildScenario(SOURCE_SCENARIO));

function assertKnownOrder(number: string) {
  if (number !== ORDER_NUMBER) throw new AppError('not_found', 'Заявка не найдена');
}
