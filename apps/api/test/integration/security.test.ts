import { sql } from 'kysely';
import { describe, expect, it } from 'vitest';
import { DEMO, HOUR, ORDER, PDF, order, problem, unlimited, useHarness } from '../support/harness';

const h = useHarness();

describe('защита', () => {
  it('посетители изолированы: чужие действия не видны, чужой счёт не скачать', async () => {
    const [a, b] = [h.visitor(), h.visitor()];
    await a.goto('completed');
    await b.goto('received');
    expect((await a.view()).processing).toBe('completed');
    expect((await b.view()).processing).toBe('received');
    expect((await a.get(PDF)).statusCode).toBe(200);
    expect(problem(await b.get(PDF))).toBe('404 not_found');
  });

  it('подделанная и просроченная сессии не дают доступа к данным', async () => {
    const forged = h.visitor();
    forged.cookie = `__Host-bc_session=${'A'.repeat(43)}`;
    expect((await forged.view()).processing).toBe('invoiced');
    forged.cookie = `__Host-bc_session=' OR 1=1 --`;
    expect((await forged.view()).processing).toBe('invoiced');

    let now = Date.now();
    const v = h.visitor(await h.startApp({ service: { clock: () => new Date(now) } }));
    await v.goto('completed');
    const stale = v.cookie;
    now += 25 * HOUR;
    expect((await v.view()).processing).toBe('invoiced');
    // действие с просроченной сессией начинает новую копию и новую сессию, а не продлевает старую
    expect(await v.goto('received')).toMatchObject({ processing: 'received', version: 7 });
    expect(v.cookie).not.toBe(stale);
  });

  it('CSRF: запросы с чужих сайтов, включая соседний поддомен, отклоняются', async () => {
    const v = h.visitor();
    for (const site of ['cross-site', 'same-site', 'none']) {
      expect(problem(await v.post(`${DEMO}/scenario`, { scenario: 'received' }, { 'sec-fetch-site': site }))).toBe('403 forbidden_origin');
    }
    const old = (origin: string) =>
      v.send('POST', `${DEMO}/scenario`, { 'content-type': 'application/json', 'idempotency-key': crypto.randomUUID(), origin }, '{"scenario":"received"}');
    for (const origin of ['https://evil.example', 'http://cabinet.example', 'null']) expect(problem(await old(origin))).toBe('403 forbidden_origin');
    expect(await h.count('sessions')).toBe(0);
    // свой origin задан в настройках: за TLS-прокси сервер сам его не видит
    expect(order(await old('https://cabinet.example')).processing).toBe('received');
  });

  it('некорректный ввод отсекается до базы', async () => {
    const v = h.visitor();
    const bad = async (body: unknown, headers = {}) => problem(await v.post(`${ORDER}/payment-report`, body, headers));
    expect(await bad('{')).toBe('400 bad_request');
    expect(await bad('')).toBe('400 bad_request');
    expect(await bad('null')).toBe('400 bad_request');
    expect(await bad('{"__proto__":{"a":1},"expectedVersion":7}')).toBe('400 bad_request');
    expect(await bad({ expectedVersion: '1' })).toBe('400 bad_request');
    expect(await bad({ expectedVersion: 7, payment: 'paid' })).toBe('400 bad_request');
    expect(await bad({ expectedVersion: 7 }, { 'idempotency-key': 'x' })).toBe('400 bad_request');
    expect(await bad({ expectedVersion: 7 }, { 'content-type': 'text/plain' })).toBe('415 unsupported_media_type');
    expect(await bad({ expectedVersion: 7, pad: 'x'.repeat(5000) })).toBe('413 payload_too_large');
    expect(problem(await v.post(`${ORDER}/decision`, { answer: 'paid', expectedVersion: 7 }))).toBe('400 bad_request');
    expect(problem(await v.get('/api/orders/%zz'))).toBe('400 bad_request');
    expect(await h.count('sessions')).toBe(0);
  });

  it('покупательский маршрут не умеет действий менеджера', async () => {
    const v = h.visitor();
    expect(problem(await v.post(`${ORDER}/confirm-payment`, { expectedVersion: 7 }))).toBe('404 not_found');
    expect(problem(await v.send('DELETE', ORDER, { 'content-type': 'application/json' }, '{}'))).toBe('404 not_found');
  });

  it('ответы не кэшируются и несут защитные заголовки, в том числе ошибки', async () => {
    const v = h.visitor();
    for (const r of [await v.get(ORDER), await v.get('/api/nope'), await v.post(ORDER, '{'), await v.get(PDF)]) {
      expect(r.headers).toMatchObject({
        'cache-control': 'private, no-store',
        'x-content-type-options': 'nosniff',
        'referrer-policy': 'no-referrer',
        'strict-transport-security': 'max-age=31536000',
        'cross-origin-resource-policy': 'same-origin',
        'content-security-policy': "frame-ancestors 'none'",
        'x-request-id': expect.stringMatching(/^[0-9a-f-]{36}$/),
      });
    }
  });

  it('роль приложения не может менять схему и не видит журнал миграций', async () => {
    const { rows } = await sql<{ who: string }>`SELECT current_user AS who`.execute(h.db);
    expect(rows[0]!.who).toBe('bc_test_app');
    await expect(h.db.schema.dropTable('commands').execute()).rejects.toThrow(/must be owner/);
    await expect(h.db.schema.createTable('x').addColumn('a', 'integer').execute()).rejects.toThrow(/permission denied/);
    await expect(h.db.withSchema('migrations').selectFrom('applied' as never).selectAll().execute()).rejects.toThrow(/permission denied/);
  });
});

describe('лимиты', () => {
  it('rate limit → 429 с Retry-After; сбой самого лимитера не роняет API', async () => {
    const full = await h.startApp({ limiters: { read: unlimited, write: { hit: async () => false }, newSession: unlimited } });
    const r = await h.visitor(full).post(`${DEMO}/scenario`, { scenario: 'received' });
    expect(r.headers['retry-after']).toBe('60');
    expect(problem(r)).toBe('429 rate_limited');

    const down = { hit: async () => { throw new Error('down'); } };
    const broken = await h.startApp({ limiters: { read: down, write: down, newSession: down } });
    expect((await h.visitor(broken).goto('received')).processing).toBe('received');
  });

  it('лимит новых сессий не мешает тем, у кого сессия уже есть', async () => {
    let left = 1;
    const v = h.visitor(await h.startApp({ limiters: { read: unlimited, write: unlimited, newSession: { hit: async () => left-- > 0 } } }));
    await v.goto('received');
    await v.goto('matching');
    v.cookie = null;
    expect(problem(await v.post(`${DEMO}/scenario`, { scenario: 'received' }))).toBe('429 rate_limited');
  });

  it('X-Forwarded-For учитывается только от доверенного прокси', async () => {
    const keysSeen = async (trustedProxies: string[] | number) => {
      const keys: string[] = [];
      const app = await h.startApp({ trustedProxies, limiters: { read: { hit: async (k) => keys.push(k) > 0 }, write: unlimited, newSession: unlimited } });
      await h.visitor(app).get(ORDER, { 'x-forwarded-for': '198.51.100.1, 203.0.113.7' });
      return keys;
    };
    expect(await keysSeen([])).toEqual(['127.0.0.1']);
    expect(await keysSeen(['10.0.0.0/8'])).toEqual(['127.0.0.1']);
    // берётся адрес, который добавил сам прокси, а не то, что прислал клиент левее
    expect(await keysSeen(['127.0.0.1'])).toEqual(['203.0.113.7']);
    // два узла, как на Railway: правый адрес — узел площадки, левее него — посетитель
    expect(await keysSeen(1)).toEqual(['203.0.113.7']);
    expect(await keysSeen(2)).toEqual(['198.51.100.1']);
  });

  it('число действий в одной сессии ограничено', async () => {
    const v = h.visitor();
    await v.goto('invoiced');
    await h.sql('UPDATE orders SET version = 500');
    expect(problem(await v.post(`${DEMO}/scenario`, { scenario: 'received' }))).toBe('503 demo_capacity');
  });

  it('предел живых сессий → 503 demo_capacity, просмотр и начатые сессии продолжают работать', async () => {
    let now = Date.now();
    const newSession = { hit: async () => false };
    const service = { maxLiveSessions: 2, clock: () => new Date(now) };
    const app = await h.startApp({ service });
    const [a, b] = [h.visitor(app), h.visitor(app)];
    await a.goto('decision');
    await b.goto('received');
    // именно demo_capacity, даже если исчерпан и лимит новых сессий: только по нему фронтенд уходит в браузерный режим
    const late = h.visitor(await h.startApp({ service, limiters: { read: unlimited, write: unlimited, newSession } }));
    expect(problem(await late.post(`${DEMO}/scenario`, { scenario: 'received' }))).toBe('503 demo_capacity');
    expect((await late.view()).processing).toBe('invoiced');
    expect(late.cookie).toBeNull();
    expect((await a.goto('completed')).processing).toBe('completed');
    // места освобождаются по сроку, даже если очистка ещё не прошла
    now += 25 * HOUR;
    expect((await h.visitor(app).goto('received')).processing).toBe('received');
  });
});
