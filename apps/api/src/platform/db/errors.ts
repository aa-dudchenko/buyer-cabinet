import pg from 'pg';
import { AppError } from '../errors';

/** Классы SQLSTATE, при которых запрос верен, но база сейчас не может его выполнить. */
const TRANSIENT = [
  '08', // обрыв соединения
  '25P', // истёк срок простоя транзакции или самой транзакции
  '28', // отказ во входе
  '3D', // базы нет
  '40', // взаимная блокировка, конфликт сериализации
  '53', // кончились ресурсы или соединения
  '55P03', // не дождались блокировки
  '57', // запрос отменён по времени, база останавливается или запускается
];
/** Сбой до ответа базы: у таких ошибок драйвера есть только текст. */
const DRIVER_FAILURE = /connection|timeout|timed out|discarded/i;
const NETWORK_CODE = /^E[A-Z_]+$/;

function isUnavailable(error: unknown): boolean {
  if (error instanceof pg.DatabaseError) return TRANSIENT.some((prefix) => error.code?.startsWith(prefix));
  if (error instanceof AggregateError) return error.errors.some(isUnavailable);
  if (!(error instanceof Error) || error instanceof AppError) return false;
  return NETWORK_CODE.test((error as NodeJS.ErrnoException).code ?? '') || DRIVER_FAILURE.test(error.message);
}

/** Единая точка перевода ошибок базы. Неожиданные (ошибка в SQL, нарушенный CHECK) идут дальше как есть и станут `internal`. */
export async function translateDbErrors<T>(run: () => Promise<T>): Promise<T> {
  try {
    return await run();
  } catch (e) {
    if (isUnavailable(e)) throw new AppError('unavailable', 'База данных временно недоступна', { cause: e });
    throw e;
  }
}

export const violates = (error: unknown, ...constraints: string[]): boolean =>
  error instanceof pg.DatabaseError && error.code === '23505' && constraints.includes(error.constraint ?? '');
