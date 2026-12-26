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
import { ApiError } from './problem';
import { WriteConflict, type OrderRepository } from './repository';
import type { SessionToken } from './security';

export type Operation =
  | { kind: 'buyer'; command: Command; expectedVersion: number }
  | { kind: 'demo_action'; action: DemoActionId; expectedVersion: number }
  | { kind: 'demo_scenario'; scenario: ScenarioId };

/** Больше стольких действий одна демо-заявка не принимает: журнал команд не растёт бесконечно. */
export const MAX_VERSION = 500;

export interface ServiceConfig {
  sessionTtlMs: number;
  dailyWriteBudget: number;
}

export interface MutationResult {
  order: OrderState;
  replayed: boolean;
}

export class OrderService {
  private readonly repo: OrderRepository;
  private readonly config: ServiceConfig;
  constructor(repo: OrderRepository, config: ServiceConfig) {
    this.repo = repo;
    this.config = config;
  }

  /**
   * Без сессии показываем заявку из учебных данных, ничего не записывая: просмотр
   * (и любой бот) не тратит квоту базы. Своя копия создаётся при первом действии.
   */
  async view(session: SessionToken | null, number: string, now: Date): Promise<OrderState> {
    assertKnownOrder(number);
    const stored = session && (await this.repo.load(session.id, number, now)).order;
    return stored ? stored.state : buildScenario(SOURCE_SCENARIO);
  }

  /** `openSession` вызывается, только если своей копии у посетителя ещё нет. */
  async mutate(
    session: SessionToken | null,
    number: string,
    op: Operation,
    idempotencyKey: string,
    now: Date,
    openSession: () => Promise<SessionToken>,
  ): Promise<MutationResult> {
    assertKnownOrder(number);
    const meta = { idempotencyKey, request: JSON.stringify(op), now };

    const loaded = session
      ? await this.repo.load(session.id, number, now, idempotencyKey)
      : { order: null, previous: null, rowsWrittenToday: await this.repo.rowsWrittenToday(now) };

    if (loaded.order && loaded.previous) return replay(loaded.order.state, loaded.previous.request, meta.request);
    if (loaded.rowsWrittenToday >= this.config.dailyWriteBudget) {
      throw new ApiError('demo_capacity', 'Суточный лимит демо-сервера исчерпан');
    }

    const current = loaded.order?.state ?? buildScenario(SOURCE_SCENARIO);
    if (current.version >= MAX_VERSION) throw new ApiError('rate_limited', 'Слишком много действий в одной демо-сессии');
    const next = apply(current, op, now);

    if (!loaded.order) {
      const opened = await openSession();
      await this.repo.create(opened.id, new Date(now.getTime() + this.config.sessionTtlMs), next, meta);
      return { order: next, replayed: false };
    }

    try {
      if (op.kind === 'demo_scenario') await this.repo.replace(loaded.order, next, meta);
      else await this.repo.update(loaded.order, next, meta);
      return { order: next, replayed: false };
    } catch (e) {
      if (!(e instanceof WriteConflict)) throw e;
      // гонку выиграл либо повтор этого же запроса, либо другая вкладка
      const again = await this.repo.load(session!.id, number, now, idempotencyKey);
      if (again.order && again.previous) return replay(again.order.state, again.previous.request, meta.request);
      throw versionConflict();
    }
  }
}

function apply(current: OrderState, op: Operation, now: Date): OrderState {
  if (op.kind === 'demo_scenario') return { ...buildScenario(op.scenario), version: current.version + 1 };
  if (op.expectedVersion !== current.version) throw versionConflict();

  const command = op.kind === 'buyer' ? op.command : demoCommand(current, op.action);
  if (!command) throw new ApiError('invalid_transition', 'Это действие сейчас недоступно');
  try {
    return decide(current, command, { actor: op.kind === 'buyer' ? 'buyer' : 'manager', now: now.toISOString() });
  } catch (e) {
    if (e instanceof DomainError) throw new ApiError('invalid_transition', e.message, { cause: e });
    throw e;
  }
}

function replay(order: OrderState, previous: string, request: string): MutationResult {
  if (previous !== request) throw new ApiError('idempotency_mismatch', 'Idempotency-Key уже использован для другого запроса');
  return { order, replayed: true };
}

const versionConflict = () => new ApiError('version_conflict', 'Заявка изменилась с момента загрузки страницы');

function assertKnownOrder(number: string) {
  if (number !== ORDER_NUMBER) throw new ApiError('not_found', 'Заявка не найдена');
}
