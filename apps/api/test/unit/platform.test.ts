import pg from 'pg';
import { describe, expect, it, vi } from 'vitest';
import { loadConfig, loadMigrationConfig } from '../../src/config';
import { toKopecks } from '../../src/modules/orders/infrastructure/mapping';
import { runPeriodically } from '../../src/modules/sessions/cleanup';
import { translateDbErrors } from '../../src/platform/db/errors';
import { AppError } from '../../src/platform/errors';
import { clientKey } from '../../src/platform/http/clientKey';
import { createMemoryRateLimiter } from '../../src/platform/http/rateLimit';
import { describeError } from '../../src/platform/logger';

describe('настройки', () => {
  const valid = { DATABASE_URL: 'postgres://u:p@db/x', PUBLIC_ORIGIN: 'https://cabinet.example' };

  it('значения по умолчанию безопасны; пустая переменная — то же, что её отсутствие', () => {
    expect(loadConfig({ ...valid, TRUSTED_PROXIES: '', PORT: '' })).toMatchObject({ port: 8787, host: '127.0.0.1', trustedProxies: [], sessionTtlMs: 86_400_000 });
    expect(loadConfig({ ...valid, TRUSTED_PROXIES: '127.0.0.1, 10.0.0.0/8,::1' }).trustedProxies).toEqual(['127.0.0.1', '10.0.0.0/8', '::1']);
    expect(loadConfig({ ...valid, TRUSTED_PROXIES: '2' }).trustedProxies).toBe(2);
  });

  it('ошибка называет переменную, но не показывает значение', () => {
    const message = (env: object) => {
      try {
        loadConfig(env as NodeJS.ProcessEnv);
      } catch (e) {
        return (e as Error).message;
      }
      return 'принято';
    };
    expect(message({})).toMatch(/DATABASE_URL, PUBLIC_ORIGIN/);
    const secret = message({ ...valid, DATABASE_URL: 'mysql://u:hunter2@db/x' });
    expect(secret).toContain('DATABASE_URL');
    expect(secret).not.toContain('hunter2');
    for (const bad of [{ PORT: '0' }, { PORT: '80a' }, { PUBLIC_ORIGIN: 'https://cabinet.example/' }, { PUBLIC_ORIGIN: 'cabinet.example' }, { TRUSTED_PROXIES: 'true' }, { TRUSTED_PROXIES: '0' }, { TRUSTED_PROXIES: '99' }, { TRUSTED_PROXIES: '0.0.0.0/0' }, { TRUSTED_PROXIES: '10.0.0.0/40' }, { LOG_LEVEL: 'loud' }]) {
      expect(message({ ...valid, ...bad })).toContain(Object.keys(bad)[0]);
    }
    expect(() => loadMigrationConfig({ MIGRATION_DATABASE_URL: valid.DATABASE_URL, APP_DB_ROLE: 'x; DROP' })).toThrow(/APP_DB_ROLE/);
  });
});

describe('ключ посетителя', () => {
  it('IPv6 группируется по /64', () => {
    expect(clientKey('2001:db8:0:1::5')).toBe(clientKey('2001:0db8:0:1:ffff::1'));
    expect(clientKey('2001:db8::1')).toBe('2001:db8:0:0::/64');
    expect(clientKey('2001:db8:0:2::5')).not.toBe(clientKey('2001:db8:0:1::5'));
  });
  it('IPv4 различаются, даже когда приходят через IPv6-сокет', () => {
    expect(clientKey('203.0.113.7')).toBe('203.0.113.7');
    expect(clientKey('::ffff:203.0.113.7')).toBe('203.0.113.7');
  });
});

describe('лимит запросов в памяти', () => {
  it('считает по ключу и открывается через минуту', async () => {
    let now = 0;
    const limiter = createMemoryRateLimiter(2, { now: () => now });
    const hits = async (key: string, n: number) => Promise.all(Array.from({ length: n }, () => limiter.hit(key)));
    expect(await hits('a', 3)).toEqual([true, true, false]);
    expect(await hits('b', 1)).toEqual([true]);
    now = 60_000;
    expect(await hits('a', 1)).toEqual([true]);
  });
  it('память ограничена: вытесняется самое старое окно', async () => {
    const limiter = createMemoryRateLimiter(1, { maxKeys: 2, now: () => 0 });
    for (const key of ['a', 'b', 'c']) await limiter.hit(key);
    expect(await limiter.hit('c')).toBe(false);
    expect(await limiter.hit('a')).toBe(true);
  });
});

describe('ошибки базы', () => {
  const dbError = (code: string) => Object.assign(new pg.DatabaseError('текст', 5, 'error'), { code });
  const translate = (error: Error) => translateDbErrors(() => Promise.reject(error)).catch((e: unknown) => e);

  it('временные становятся unavailable, ошибки кода и нарушения схемы — нет', async () => {
    const down = [dbError('57P01'), dbError('55P03'), dbError('25P04'), dbError('53300'), Object.assign(new Error('x'), { code: 'ECONNREFUSED' }), new AggregateError([Object.assign(new Error('x'), { code: 'ECONNREFUSED' })]), new Error('Connection terminated unexpectedly'), new Error('Query read timeout')];
    for (const e of down) expect(await translate(e)).toMatchObject({ code: 'unavailable', cause: e });
    for (const e of [dbError('42P01'), dbError('23514'), new TypeError('x is undefined')]) expect(await translate(e)).toBe(e);
  });

  it('в журнал не попадают значения строк', () => {
    const error = Object.assign(dbError('23505'), { detail: 'Key (id)=(hash-of-token) already exists.', constraint: 'sessions_pkey' });
    const text = JSON.stringify(describeError(new AppError('unavailable', 'нет базы', { cause: error })));
    expect(text).toContain('sessions_pkey');
    expect(text).not.toContain('hash-of-token');
  });
});

it('сумма из bigint — точное целое или ошибка', () => {
  expect(toKopecks('13178600')).toBe(13_178_600);
  for (const bad of ['9007199254740993', '1.5', '', 'x']) expect(() => toKopecks(bad)).toThrow(RangeError);
});

it('периодическая задача: запуски не накладываются, остановка дожидается текущего', async () => {
  vi.useFakeTimers();
  let finish = () => {};
  const task = vi.fn(() => new Promise<void>((resolve) => (finish = resolve)));
  const job = runPeriodically(task, 1000);
  await vi.advanceTimersByTimeAsync(5000);
  expect(task).toHaveBeenCalledTimes(1);
  finish();
  await vi.advanceTimersByTimeAsync(1000);
  expect(task).toHaveBeenCalledTimes(2);
  let stopped = false;
  const stopping = job.stop().then(() => (stopped = true));
  await vi.advanceTimersByTimeAsync(0);
  expect(stopped).toBe(false);
  finish();
  await stopping;
  await vi.advanceTimersByTimeAsync(5000);
  expect(task).toHaveBeenCalledTimes(2);
  vi.useRealTimers();
});
