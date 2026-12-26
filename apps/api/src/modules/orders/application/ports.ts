import type { OrderState } from '@bc/shared';

/** Заявка под блокировкой: до конца транзакции её никто не изменит. */
export interface LockedOrder {
  id: string;
  state: OrderState;
}

export interface CommandRecord {
  idempotencyKey: string;
  request: unknown;
  at: Date;
}

export interface NewSession {
  id: string;
  expiresAt: Date;
}

/** Запись заявки. Всё, что сделано через один `OrderTransaction`, сохраняется целиком или не сохраняется вовсе. */
export interface OrderTransaction {
  /** Только через живую сессию: просроченная или чужая заявку не находит. */
  lock(sessionId: string, number: string, now: Date): Promise<LockedOrder | null>;
  /** Запрос, который уже выполнялся с этим ключом. */
  findRequest(orderId: string, idempotencyKey: string): Promise<{ request: unknown } | null>;
  create(session: NewSession, state: OrderState, command: CommandRecord): Promise<void>;
  /** Результат одной команды: пишется только изменившееся. */
  update(previous: LockedOrder, next: OrderState, command: CommandRecord): Promise<void>;
  /** Содержимое заменяется целиком. */
  replace(previous: LockedOrder, next: OrderState, command: CommandRecord): Promise<void>;
}

export interface OrderStore {
  /** Согласованный снимок: части заявки не могут оказаться из разных версий. */
  find(sessionId: string, number: string, now: Date): Promise<OrderState | null>;
  transaction<T>(work: (tx: OrderTransaction) => Promise<T>): Promise<T>;
  /** Останавливает счёт на `limit`: точное число сверх предела никому не нужно. */
  countLiveSessions(now: Date, limit: number): Promise<number>;
}

export interface InvoiceFiles {
  /** Файл учебного счёта. Имени не принимает: из запроса в путь ничего попасть не может. */
  read(): Promise<Buffer>;
}

export type Clock = () => Date;
