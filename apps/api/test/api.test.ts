import { applyD1Migrations, createScheduledController, reset } from 'cloudflare:test';
import { env as rawEnv } from 'cloudflare:workers';
import type { DemoActionId, OrderResponse, OrderState, Problem, ScenarioId } from '@bc/shared';
import { afterEach, beforeEach, describe, expect, inject, it, vi } from 'vitest';
import type { Env } from '../src/env';
import worker from '../src/index';
import { clientKey } from '../src/security';
import { MAX_VERSION } from '../src/service';

const base = rawEnv as unknown as Env;
const ORIGIN = 'https://cabinet.example';
const ORDER = '/api/orders/853933';
const DEMO = '/api/demo/orders/853933';
const PDF = `${ORDER}/invoices/DEMO-853933/pdf`;

const unlimited = { limit: async () => ({ success: true }) } as unknown as RateLimit;
const pdfAssets = { fetch: async () => new Response('%PDF-1.4 test') } as unknown as Fetcher;
let env: Env;

/** Браузер одного посетителя: помнит cookie, шлёт заголовки, как настоящая страница. */
class Visitor {
  cookie: string | null = null;

  async raw(path: string, init: RequestInit = {}): Promise<Response> {
    const headers = new Headers(init.headers);
    if (this.cookie) headers.set('Cookie', this.cookie);
    const ctx = { waitUntil() {}, passThroughOnException() {} } as unknown as ExecutionContext;
    const response = await worker.fetch(new Request(ORIGIN + path, { ...init, headers }), env, ctx);
    const set = response.headers.get('Set-Cookie');
    if (set) this.cookie = set.split(';')[0]!;
    return response;
  }

  post(path: string, body: unknown, headers: Record<string, string> = {}) {
    return this.raw(path, {
      method: 'POST',
      body: typeof body === 'string' ? body : JSON.stringify(body),
      headers: { 'Content-Type': 'application/json', 'Sec-Fetch-Site': 'same-origin', 'Idempotency-Key': crypto.randomUUID(), ...headers },
    });
  }

  view = async () => order(await this.raw(ORDER));
  goto = async (scenario: ScenarioId) => order(await this.post(`${DEMO}/scenario`, { scenario }));
  act = async (action: DemoActionId) => this.post(`${DEMO}/actions`, { action, expectedVersion: (await this.view()).version });
}

async function order(r: Response): Promise<OrderState> {
  expect(r.status).toBe(200);
  return ((await r.json()) as OrderResponse).order;
}
async function problem(r: Response) {
  expect(r.headers.get('Content-Type')).toContain('application/problem+json');
  const p = (await r.json()) as Problem;
  return `${p.status} ${p.code}`;
}
const count = async (table: string) => (await base.DB.prepare(`SELECT COUNT(*) AS n FROM ${table}`).first<{ n: number }>())!.n;

beforeEach(async () => {
  vi.spyOn(console, 'log').mockImplementation(() => {});
  vi.spyOn(console, 'error').mockImplementation(() => {});
  await applyD1Migrations(base.DB, inject('migrations'));
  env = { ...base, ASSETS: pdfAssets, READ_LIMITER: unlimited, WRITE_LIMITER: unlimited, SESSION_LIMITER: unlimited, SESSION_TTL_HOURS: 24, DAILY_WRITE_BUDGET: 80_000 };
});
afterEach(async () => {
  vi.restoreAllMocks();
  vi.useRealTimers();
  await reset();
});

describe('просмотр', () => {
  it('новый посетитель видит учебные данные, в базу ничего не пишется', async () => {
    const v = new Visitor();
    const o = await v.view();
    expect(o).toMatchObject({ number: '853933', processing: 'invoiced', payment: 'awaiting_payment', invoice: { amountKopecks: 13_178_600 } });
    expect(o.items.find((i) => i.id === 10)).toMatchObject({ state: 'searching', offer: null });
    expect(v.cookie).toBeNull();
    expect(await count('sessions')).toBe(0);
  });

  it('неизвестная заявка и неизвестный адрес → 404 problem+json', async () => {
    const v = new Visitor();
    expect(await problem(await v.raw('/api/orders/1'))).toBe('404 not_found');
    expect(await problem(await v.raw('/api/nope'))).toBe('404 not_found');
  });
});

describe('действия', () => {
  it('состояние сохраняется в базе ровно таким, каким его вернула команда', async () => {
    const v = new Visitor();
    for (const id of ['received', 'matching', 'decision', 'invoiced', 'verifying', 'assembling', 'shipped', 'completed'] as const) {
      const returned = await v.goto(id);
      expect(await v.view()).toEqual(returned);
    }
  });

  it('полный путь заявки через API, история копится, версия растёт на 1', async () => {
    const v = new Visitor();
    let o = await v.goto('received');
    const step = async (r: Response) => {
      const next = await order(r);
      expect(next.version).toBe(o.version + 1);
      expect(next.events.length).toBeGreaterThan(o.events.length);
      expect(await v.view()).toEqual(next);
      o = next;
    };
    for (const a of ['start_matching', 'match_next', 'match_next', 'request_decision'] as const) await step(await v.act(a));
    await step(await v.post(`${ORDER}/decision`, { answer: 'wait_all', expectedVersion: o.version }));
    expect(o).toMatchObject({ processing: 'matching', decision: 'wait_all' });
    await step(await v.post(`${ORDER}/decision`, { answer: 'invoice_now', expectedVersion: o.version }));
    await step(await v.post(`${ORDER}/payment-report`, { expectedVersion: o.version }));
    for (const a of ['confirm_payment', 'ship', 'exclude_pending', 'deliver'] as const) await step(await v.act(a));
    expect(o).toMatchObject({ processing: 'completed', payment: 'paid', invoice: { amountKopecks: 13_178_600 } });
  });

  it('первое действие создаёт сессию с безопасной cookie, в базе — только хеш токена', async () => {
    const v = new Visitor();
    const { version } = await v.view();
    const r = await v.post(`${ORDER}/payment-report`, { expectedVersion: version });
    expect((await order(r)).payment).toBe('verifying');
    const cookie = r.headers.get('Set-Cookie')!;
    for (const part of ['__Host-bc_session=', 'HttpOnly', 'Secure', 'SameSite=Strict', 'Path=/']) expect(cookie).toContain(part);
    const token = v.cookie!.split('=')[1]!;
    const row = await base.DB.prepare('SELECT id FROM sessions').first<{ id: string }>();
    expect(row!.id).not.toBe(token);
    expect((await v.view()).payment).toBe('verifying');
  });

  it('недопустимый переход → 409, состояние не меняется', async () => {
    const v = new Visitor();
    const before = await v.goto('invoiced');
    expect(await problem(await v.act('ship'))).toBe('409 invalid_transition');
    expect(await v.view()).toEqual(before);
  });

  it('отмена отзывает счёт: PDF больше не выдаётся', async () => {
    const v = new Visitor();
    await v.goto('invoiced');
    expect((await v.raw(PDF)).status).toBe(200);
    await order(await v.act('cancel'));
    expect(await problem(await v.raw(PDF))).toBe('404 not_found');
  });
});

describe('гонки и повторы', () => {
  it('две одновременные команды на одной версии: одна проходит, вторая получает 409, половинчатой записи нет', async () => {
    const v = new Visitor();
    const { version, events } = await v.goto('invoiced');
    const [a, b] = await Promise.all([
      v.post(`${ORDER}/payment-report`, { expectedVersion: version }),
      v.post(`${DEMO}/actions`, { action: 'exclude_pending', expectedVersion: version }),
    ]);
    expect([a.status, b.status].sort()).toEqual([200, 409]);
    const o = await v.view();
    expect(o.version).toBe(version + 1);
    expect(o.events).toHaveLength(events.length + 1);
  });

  it('проигравший batch откатывается целиком (UNIQUE в журнале команд)', async () => {
    const v = new Visitor();
    const before = await v.goto('invoiced');
    // «другая вкладка» уже заняла следующую версию, а строка заявки ещё старая
    await base.DB.prepare(`INSERT INTO commands SELECT id, ?, 'other', '{}', 0 FROM orders`).bind(before.version + 1).run();
    expect(await problem(await v.post(`${ORDER}/payment-report`, { expectedVersion: before.version }))).toBe('409 version_conflict');
    expect(await v.view()).toEqual(before);
  });

  it('повтор с тем же ключом не выполняется дважды — и последовательно, и параллельно', async () => {
    const v = new Visitor();
    const { version } = await v.goto('invoiced');
    const key = { 'Idempotency-Key': crypto.randomUUID() };
    const send = () => v.post(`${ORDER}/payment-report`, { expectedVersion: version }, key);
    const responses = [...(await Promise.all([send(), send()])), await send()];
    for (const r of responses) expect((await order(r)).version).toBe(version + 1);
    expect(responses[2]!.headers.get('Idempotent-Replayed')).toBe('true');
  });

  it('тот же ключ для другого запроса → 422', async () => {
    const v = new Visitor();
    const { version } = await v.goto('invoiced');
    const key = { 'Idempotency-Key': crypto.randomUUID() };
    await order(await v.post(`${ORDER}/payment-report`, { expectedVersion: version }, key));
    expect(await problem(await v.post(`${DEMO}/scenario`, { scenario: 'received' }, key))).toBe('422 idempotency_mismatch');
  });

  it('действие на устаревшем экране → 409 version_conflict', async () => {
    const v = new Visitor();
    const { version } = await v.goto('invoiced');
    await v.goto('decision');
    expect(await problem(await v.post(`${ORDER}/payment-report`, { expectedVersion: version }))).toBe('409 version_conflict');
  });
});

describe('защита', () => {
  it('посетители изолированы: чужие действия не видны, чужой счёт не скачать', async () => {
    const [a, b] = [new Visitor(), new Visitor()];
    await a.goto('completed');
    await b.goto('received');
    expect((await a.view()).processing).toBe('completed');
    expect((await b.view()).processing).toBe('received');
    expect((await a.raw(PDF)).status).toBe(200);
    expect(await problem(await b.raw(PDF))).toBe('404 not_found');
  });

  it('подделанная и просроченная сессии не дают доступа к данным', async () => {
    const forged = new Visitor();
    forged.cookie = `__Host-bc_session=${'A'.repeat(43)}`;
    expect((await forged.view()).processing).toBe('invoiced');
    forged.cookie = `__Host-bc_session=' OR 1=1 --`;
    expect((await forged.view()).processing).toBe('invoiced');

    const v = new Visitor();
    await v.goto('completed');
    vi.useFakeTimers({ now: Date.now() + 25 * 3_600_000, toFake: ['Date'] });
    expect((await v.view()).processing).toBe('invoiced');
  });

  it('CSRF: запросы с чужих сайтов, включая соседний поддомен, отклоняются', async () => {
    const v = new Visitor();
    for (const site of ['cross-site', 'same-site', 'none']) {
      expect(await problem(await v.post(`${DEMO}/scenario`, { scenario: 'received' }, { 'Sec-Fetch-Site': site }))).toBe('403 forbidden_origin');
    }
    const old = await v.raw(`${DEMO}/scenario`, { method: 'POST', body: '{}', headers: { 'Content-Type': 'application/json', Origin: 'https://evil.example' } });
    expect(await problem(old)).toBe('403 forbidden_origin');
    expect(await count('sessions')).toBe(0);
  });

  it('некорректный ввод отсекается до базы', async () => {
    const v = new Visitor();
    const bad = async (body: unknown, headers = {}) => problem(await v.post(`${ORDER}/payment-report`, body, headers));
    expect(await bad('{')).toBe('400 bad_request');
    expect(await bad({ expectedVersion: '1' })).toBe('400 bad_request');
    expect(await bad({ expectedVersion: 7, payment: 'paid' })).toBe('400 bad_request');
    expect(await bad({ expectedVersion: 7 }, { 'Idempotency-Key': 'x' })).toBe('400 bad_request');
    expect(await bad({ expectedVersion: 7 }, { 'Content-Type': 'text/plain' })).toBe('415 unsupported_media_type');
    expect(await bad({ expectedVersion: 7, pad: 'x'.repeat(5000) })).toBe('413 payload_too_large');
    expect(await problem(await v.post(`${ORDER}/decision`, { answer: 'paid', expectedVersion: 7 }))).toBe('400 bad_request');
    expect(await count('sessions')).toBe(0);
  });

  it('покупательский маршрут не умеет действий менеджера', async () => {
    const v = new Visitor();
    expect(await problem(await v.post(`${ORDER}/confirm-payment`, { expectedVersion: 7 }))).toBe('404 not_found');
  });

  it('ответы не кэшируются и несут защитные заголовки', async () => {
    const r = await new Visitor().raw(ORDER);
    expect(r.headers.get('Cache-Control')).toBe('private, no-store');
    expect(r.headers.get('X-Content-Type-Options')).toBe('nosniff');
    expect(r.headers.get('X-Request-Id')).toMatch(/^[0-9a-f-]{36}$/);
  });

  it('rate limit → 429 с Retry-After; сбой самого лимитера не роняет API', async () => {
    env.WRITE_LIMITER = { limit: async () => ({ success: false }) } as unknown as RateLimit;
    const r = await new Visitor().post(`${DEMO}/scenario`, { scenario: 'received' });
    expect(r.headers.get('Retry-After')).toBe('60');
    expect(await problem(r)).toBe('429 rate_limited');

    vi.spyOn(console, 'warn').mockImplementation(() => {});
    env.WRITE_LIMITER = { limit: async () => { throw new Error('down'); } } as unknown as RateLimit;
    expect((await new Visitor().goto('received')).processing).toBe('received');
  });

  it('IPv6 группируется по /64', () => {
    const key = (ip: string) => clientKey(new Request(ORIGIN, { headers: { 'CF-Connecting-IP': ip } }));
    expect(key('2001:db8:0:1::5')).toBe(key('2001:0db8:0:1:ffff::1'));
    expect(key('2001:db8::1')).toBe('2001:db8:0:0::/64');
    expect(key('2001:db8:0:2::5')).not.toBe(key('2001:db8:0:1::5'));
    expect(key('203.0.113.7')).toBe('203.0.113.7');
  });
});

describe('отказоустойчивость', () => {
  it('суточный бюджет записи исчерпан → 503 demo_capacity, просмотр продолжает работать', async () => {
    const v = new Visitor();
    await v.goto('decision');
    const written = (await base.DB.prepare('SELECT rows_written AS n FROM daily_usage').first<{ n: number }>())!.n;
    expect(written).toBeGreaterThan(20);
    env.DAILY_WRITE_BUDGET = written;
    expect(await problem(await v.post(`${DEMO}/scenario`, { scenario: 'received' }))).toBe('503 demo_capacity');
    expect(await problem(await new Visitor().post(`${DEMO}/scenario`, { scenario: 'received' }))).toBe('503 demo_capacity');
    expect((await v.view()).processing).toBe('awaiting_decision');
  });

  it('число действий в одной сессии ограничено', async () => {
    const v = new Visitor();
    await v.goto('invoiced');
    await base.DB.prepare('UPDATE orders SET version = ?').bind(MAX_VERSION).run();
    expect(await problem(await v.post(`${DEMO}/scenario`, { scenario: 'received' }))).toBe('429 rate_limited');
  });

  it('база недоступна: 503 без внутренних подробностей, гость всё равно видит заявку', async () => {
    const v = new Visitor();
    await v.goto('invoiced');
    const down = () => { throw new Error('D1_ERROR: secret detail'); };
    env.DB = { prepare: base.DB.prepare.bind(base.DB), batch: async () => down() } as unknown as D1Database;
    const r = await v.raw(ORDER);
    expect(await r.clone().text()).not.toContain('secret');
    expect(await problem(r)).toBe('503 unavailable');
    expect((await new Visitor().view()).processing).toBe('invoiced');
  });

  it('схема не принимает невозможные состояния даже в обход кода', async () => {
    await new Visitor().goto('invoiced');
    await expect(base.DB.prepare(`UPDATE orders SET processing = 'shipped'`).run()).rejects.toThrow(/CHECK/);
    await expect(base.DB.prepare(`UPDATE order_items SET state = 'matched' WHERE position = 10`).run()).rejects.toThrow(/CHECK/);
    await expect(base.DB.prepare('UPDATE order_items SET line_total_kopecks = 0 WHERE position = 1').run()).rejects.toThrow(/CHECK/);
  });

  it('cron удаляет истёкшие сессии со всем содержимым и не трогает живые', async () => {
    const [old, alive] = [new Visitor(), new Visitor()];
    await old.goto('completed');
    await base.DB.prepare('UPDATE sessions SET expires_at = 1').run();
    await alive.goto('decision');
    await worker.scheduled(createScheduledController(), env);
    expect(await count('sessions')).toBe(1);
    expect(await count('order_items')).toBe(10);
    expect((await alive.view()).processing).toBe('awaiting_decision');
  });
});
