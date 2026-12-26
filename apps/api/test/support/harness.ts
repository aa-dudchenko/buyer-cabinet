import type { DemoActionId, OrderResponse, OrderState, Problem, ScenarioId } from '@bc/shared';
import type { FastifyInstance, LightMyRequestResponse } from 'fastify';
import pg from 'pg';
import { afterAll, beforeAll, beforeEach, expect, inject } from 'vitest';
import { buildApp, type AppDeps } from '../../src/app';
import { createOrderService, type OrderServiceDeps } from '../../src/modules/orders/application/orderService';
import { createPgOrderStore } from '../../src/modules/orders/infrastructure/pgOrderStore';
import { openDatabase, type Db } from '../../src/platform/db/database';
import type { RateLimiter } from '../../src/platform/http/rateLimit';
import { appUrl, cloneDatabase, dropDatabase, ownerUrl } from './databases';

export const ORIGIN = 'https://cabinet.example';
export const ORDER = '/api/orders/853933';
export const DEMO = '/api/demo/orders/853933';
export const PDF = `${ORDER}/invoices/DEMO-853933/pdf`;
export const HOUR = 3_600_000;

export const unlimited: RateLimiter = { hit: async () => true };

export interface Harness {
  db: Db;
  /** Запрос владельцем схемы, в обход приложения. */
  sql: <T extends pg.QueryResultRow = pg.QueryResultRow>(text: string, values?: unknown[]) => Promise<T[]>;
  count: (table: string) => Promise<number>;
  databaseName: string;
  /** Ещё один экземпляр приложения на той же базе или на другом подключении. */
  startApp: (overrides?: AppOverrides) => Promise<FastifyInstance>;
  visitor: (app?: FastifyInstance) => Visitor;
}
type AppOverrides = Partial<AppDeps> & { db?: Db; service?: Partial<OrderServiceDeps> };

/** Настоящее приложение на своей базе PostgreSQL: одна база на файл тестов, перед каждым тестом она пуста. */
export function useHarness(): Harness {
  const databaseName = `bc_test_${process.pid}_${crypto.randomUUID().slice(0, 8)}`;
  const apps: FastifyInstance[] = [];
  let owner: pg.Pool;
  let main: FastifyInstance;

  const h: Harness = {
    db: undefined as unknown as Db,
    databaseName,
    sql: async (text, values) => (await owner.query(text, values)).rows,
    count: async (table) => (await h.sql<{ n: number }>(`SELECT count(*)::int AS n FROM ${table}`))[0]!.n,
    async startApp({ db = h.db, service, ...overrides } = {}) {
      const app = await buildApp({
        orders: createOrderService({
          store: createPgOrderStore(db),
          invoiceFiles: { read: async () => Buffer.from('%PDF-1.4 test') },
          clock: () => new Date(),
          sessionTtlMs: 24 * HOUR,
          maxLiveSessions: 1000,
          ...service,
        }),
        checkReady: async () => void (await db.selectFrom('sessions').select('id').limit(1).execute()),
        limiters: { read: unlimited, write: unlimited, newSession: unlimited },
        sessionTtlMs: 24 * HOUR,
        publicOrigin: ORIGIN,
        trustedProxies: [],
        webRoot: null,
        logger: false,
        ...overrides,
      });
      apps.push(app);
      return app;
    },
    visitor: (app = main) => new Visitor(app),
  };

  beforeAll(async () => {
    await cloneDatabase(inject('templateDatabase'), databaseName);
    owner = new pg.Pool({ connectionString: ownerUrl(databaseName), max: 2 });
    h.db = openTestDatabase(appUrl(databaseName));
    main = await h.startApp();
  });
  beforeEach(async () => {
    await owner.query('TRUNCATE sessions CASCADE');
  });
  afterAll(async () => {
    await Promise.all(apps.map((app) => app.close()));
    await h.db?.destroy();
    await owner?.end();
    await dropDatabase(databaseName);
  });
  return h;
}

export const openTestDatabase = (connectionString: string, onConnectionError = () => {}) =>
  openDatabase({ connectionString, maxConnections: 5, onConnectionError });

/** Браузер одного посетителя: помнит cookie, шлёт заголовки, как настоящая страница. */
export class Visitor {
  cookie: string | null = null;
  private readonly app: FastifyInstance;
  constructor(app: FastifyInstance) {
    this.app = app;
  }

  async get(url: string, headers: Record<string, string> = {}) {
    return this.send('GET', url, headers);
  }

  async post(url: string, body: unknown, headers: Record<string, string> = {}) {
    return this.send(
      'POST',
      url,
      { 'content-type': 'application/json', 'sec-fetch-site': 'same-origin', 'idempotency-key': crypto.randomUUID(), ...headers },
      typeof body === 'string' ? body : JSON.stringify(body),
    );
  }

  async send(method: 'GET' | 'POST' | 'DELETE', url: string, headers: Record<string, string>, payload?: string) {
    const response = await this.app.inject({ method, url, payload, headers: { ...headers, ...(this.cookie && { cookie: this.cookie }) } });
    const set = response.headers['set-cookie'];
    if (typeof set === 'string') this.cookie = set.split(';')[0]!;
    return response;
  }

  view = async () => order(await this.get(ORDER));
  goto = async (scenario: ScenarioId) => order(await this.post(`${DEMO}/scenario`, { scenario }));
  act = async (action: DemoActionId) => this.post(`${DEMO}/actions`, { action, expectedVersion: (await this.view()).version });
}

export function order(r: LightMyRequestResponse): OrderState {
  expect(r.statusCode, r.body).toBe(200);
  return r.json<OrderResponse>().order;
}
export function problem(r: LightMyRequestResponse) {
  expect(r.headers['content-type']).toContain('application/problem+json');
  const p = r.json<Problem>();
  expect(p).toEqual({ type: 'about:blank', title: expect.any(String), status: r.statusCode, code: p.code, requestId: r.headers['x-request-id'] });
  return `${p.status} ${p.code}`;
}
