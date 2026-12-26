import { Kysely, PostgresDialect, type PostgresPool } from 'kysely';
import pg from 'pg';
import type { Database } from './schema';

export type Db = Kysely<Database>;

export interface DbOptions {
  connectionString: string;
  maxConnections: number;
  /** Соединение оборвалось само по себе, вне запроса. Запрос при этом получает свою ошибку отдельно. */
  onConnectionError: (error: Error) => void;
}

/**
 * Клиент ждёт ответа 8 секунд, поэтому сервер обязан сдаться раньше: 2 с на получение соединения
 * плюс 5 с на всю транзакцию. QUERY_TIMEOUT_MS — на случай, если база молчит и сама запрос не оборвёт.
 */
const CONNECT_TIMEOUT_MS = 2000;
const LOCK_TIMEOUT_MS = 2000;
const STATEMENT_TIMEOUT_MS = 3000;
const QUERY_TIMEOUT_MS = 4000;
const TRANSACTION_TIMEOUT_MS = 5000;

export function openDatabase({ connectionString, maxConnections, onConnectionError }: DbOptions): Db {
  const pool = new pg.Pool({
    connectionString,
    max: maxConnections,
    application_name: 'buyer-cabinet',
    connectionTimeoutMillis: CONNECT_TIMEOUT_MS,
    idleTimeoutMillis: 30_000,
    lock_timeout: LOCK_TIMEOUT_MS,
    statement_timeout: STATEMENT_TIMEOUT_MS,
    query_timeout: QUERY_TIMEOUT_MS,
    idle_in_transaction_session_timeout: TRANSACTION_TIMEOUT_MS,
    options: `-c transaction_timeout=${TRANSACTION_TIMEOUT_MS}`,
  });
  // Без обработчиков обрыв соединения роняет процесс. Пул сообщает только о простаивающих
  // соединениях, занятое в момент обрыва сообщает о нём само.
  pool.on('error', onConnectionError);
  pool.on('connect', (client) => client.on('error', onConnectionError));
  return new Kysely<Database>({ dialect: new PostgresDialect({ pool: discardingBroken(pool) }) });
}

/**
 * Если драйвер не дождался ответа, соединение остаётся занятым чужим запросом. Обычный release()
 * вернул бы его в пул, и следующий посетитель тоже завис бы. Такое соединение закрываем.
 */
function discardingBroken(pool: pg.Pool): PostgresPool {
  return {
    options: pool.options,
    end: () => pool.end(),
    async connect() {
      const client = await pool.connect();
      let broken: Error | null = null;
      return {
        async query(sql: string, parameters: readonly unknown[]) {
          if (broken) throw broken;
          try {
            return await client.query(sql, [...parameters]);
          } catch (e) {
            // ошибка от самого PostgreSQL значит, что соединение живо
            if (!(e instanceof pg.DatabaseError)) broken = e as Error;
            throw e;
          }
        },
        release: (destroy?: boolean) => client.release(destroy || broken !== null),
        // курсорами не пользуемся, поэтому из двух видов query реализован один
      } as unknown as Awaited<ReturnType<PostgresPool['connect']>>;
    },
  };
}
