import { DEMO_ACTION_IDS, INVOICE_PDF_PATH, SCENARIO_IDS, type OrderResponse } from '@bc/shared';
import { Hono, type Context } from 'hono';
import { bodyLimit } from 'hono/body-limit';
import { routePath } from 'hono/route';
import * as v from 'valibot';
import type { Env } from './env';
import { ApiError, problemResponse } from './problem';
import { OrderRepository } from './repository';
import { assertSameOrigin, clientKey, enforceLimit, newSessionToken, readSession, writeSessionCookie } from './security';
import { OrderService, type Operation } from './service';

type App = { Bindings: Env; Variables: { requestId: string } };

const Version = v.pipe(v.number(), v.integer(), v.minValue(1), v.maxValue(1_000_000));
const DecisionBody = v.strictObject({ answer: v.picklist(['invoice_now', 'wait_all']), expectedVersion: Version });
const PaymentReportBody = v.strictObject({ expectedVersion: Version });
const DemoActionBody = v.strictObject({ action: v.picklist(DEMO_ACTION_IDS), expectedVersion: Version });
const DemoScenarioBody = v.strictObject({ scenario: v.picklist(SCENARIO_IDS) });
const IdempotencyKey = v.pipe(v.string(), v.uuid());

export const app = new Hono<App>().basePath('/api');

app.use(async (c, next) => {
  const started = Date.now();
  const requestId = crypto.randomUUID();
  c.set('requestId', requestId);
  await next();
  c.header('X-Request-Id', requestId);
  c.header('X-Content-Type-Options', 'nosniff');
  c.header('Referrer-Policy', 'no-referrer');
  c.header('Strict-Transport-Security', 'max-age=31536000');
  c.header('Cross-Origin-Resource-Policy', 'same-origin');
  c.header('Content-Security-Policy', "frame-ancestors 'none'");
  c.header('Cache-Control', 'private, no-store');
  // ни токенов, ни IP: журнал можно показывать кому угодно
  console.log(JSON.stringify({ level: 'info', requestId, method: c.req.method, route: routePath(c, -1), status: c.res.status, ms: Date.now() - started }));
});

app.onError((error, c) => {
  const requestId = c.get('requestId');
  if (error instanceof ApiError) {
    if (error.code === 'unavailable') logError(requestId, error);
    return problemResponse(error.code, error.message, requestId);
  }
  logError(requestId, error);
  return problemResponse('internal', 'Внутренняя ошибка сервера', requestId);
});

app.notFound((c) => problemResponse('not_found', 'Такого адреса в API нет', c.get('requestId')));

app.get('/health', (c) => c.json({ status: 'ok' }));

app.on('GET', '/orders/*', async (c, next) => {
  await enforceLimit(c.env.READ_LIMITER, clientKey(c.req.raw));
  await next();
});

app.on(
  'POST',
  '/*',
  async (c, next) => {
    assertSameOrigin(c.req.raw);
    if (!/^application\/json\b/i.test(c.req.header('Content-Type') ?? '')) {
      throw new ApiError('unsupported_media_type', 'Ожидается Content-Type: application/json');
    }
    await enforceLimit(c.env.WRITE_LIMITER, clientKey(c.req.raw));
    await next();
  },
  bodyLimit({
    maxSize: 2048,
    onError: () => {
      throw new ApiError('payload_too_large', 'Слишком большой запрос');
    },
  }),
);

/* ─────────────── Покупатель ─────────────── */

app.get('/orders/:number', async (c) => {
  const order = await service(c).view(await readSession(c), c.req.param('number'), new Date());
  return c.json<OrderResponse>({ order });
});

app.post('/orders/:number/decision', async (c) => {
  const { answer, expectedVersion } = await body(c, DecisionBody);
  return mutate(c, c.req.param('number'), { kind: 'buyer', command: { type: 'answer_decision', answer }, expectedVersion });
});

app.post('/orders/:number/payment-report', async (c) => {
  const { expectedVersion } = await body(c, PaymentReportBody);
  return mutate(c, c.req.param('number'), { kind: 'buyer', command: { type: 'report_payment' }, expectedVersion });
});

app.get('/orders/:number/invoices/:invoice/pdf', async (c) => {
  const order = await service(c).view(await readSession(c), c.req.param('number'), new Date());
  if (order.invoice?.number !== c.req.param('invoice')) throw new ApiError('not_found', 'Счёт не найден или отозван');

  const file = await c.env.ASSETS.fetch(new URL(INVOICE_PDF_PATH, c.req.url));
  if (!file.ok || !file.body) throw new ApiError('unavailable', 'Файл счёта временно недоступен');
  return c.body(file.body, 200, {
    'Content-Type': 'application/pdf',
    'Content-Disposition': `inline; filename="invoice-${order.invoice.number}.pdf"`,
  });
});

/* ─────────────── Демо: действия «за менеджера» над своей копией заявки ─────────────── */

app.post('/demo/orders/:number/actions', async (c) => {
  const { action, expectedVersion } = await body(c, DemoActionBody);
  return mutate(c, c.req.param('number'), { kind: 'demo_action', action, expectedVersion });
});

app.post('/demo/orders/:number/scenario', async (c) => {
  const { scenario } = await body(c, DemoScenarioBody);
  return mutate(c, c.req.param('number'), { kind: 'demo_scenario', scenario });
});

/* ─────────────── Общее ─────────────── */

function service(c: Context<App>) {
  return new OrderService(new OrderRepository(c.env.DB), {
    sessionTtlMs: c.env.SESSION_TTL_HOURS * 3_600_000,
    dailyWriteBudget: c.env.DAILY_WRITE_BUDGET,
  });
}

async function mutate(c: Context<App>, number: string, op: Operation) {
  const key = v.safeParse(IdempotencyKey, c.req.header('Idempotency-Key'));
  if (!key.success) throw new ApiError('bad_request', 'Нужен заголовок Idempotency-Key с UUID');

  let opened: Awaited<ReturnType<typeof newSessionToken>> | null = null;
  const result = await service(c).mutate(await readSession(c), number, op, key.output, new Date(), async () => {
    await enforceLimit(c.env.SESSION_LIMITER, clientKey(c.req.raw));
    return (opened = await newSessionToken());
  });
  if (opened) writeSessionCookie(c, opened, c.env.SESSION_TTL_HOURS * 3600);
  if (result.replayed) c.header('Idempotent-Replayed', 'true');
  return c.json<OrderResponse>({ order: result.order });
}

async function body<S extends v.GenericSchema>(c: Context<App>, schema: S): Promise<v.InferOutput<S>> {
  const json: unknown = await c.req.json().catch((e: unknown) => {
    if (e instanceof ApiError) throw e;
    throw new ApiError('bad_request', 'Тело запроса — не JSON');
  });
  const parsed = v.safeParse(schema, json);
  if (!parsed.success) {
    const issue = parsed.issues[0];
    throw new ApiError('bad_request', `Некорректное поле: ${v.getDotPath(issue) ?? 'тело запроса'}`);
  }
  return parsed.output;
}

function logError(requestId: string, error: Error) {
  console.error(JSON.stringify({ level: 'error', requestId, error: String(error), cause: error.cause ? String(error.cause) : undefined, stack: error.stack }));
}
