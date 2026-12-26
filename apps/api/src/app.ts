import { randomUUID } from 'node:crypto';
import cookie from '@fastify/cookie';
import Fastify, { LogController, type FastifyError, type FastifyInstance, type FastifyReply, type FastifyRequest } from 'fastify';
import type { LoggerOptions } from 'pino';
import type { OrderService } from './modules/orders/application/orderService';
import { orderRoutes } from './modules/orders/http/routes';
import { AppError } from './platform/errors';
import { clientKey } from './platform/http/clientKey';
import { assertSameOrigin } from './platform/http/csrf';
import { sendProblem } from './platform/http/problem';
import { enforceLimit, type RateLimiter } from './platform/http/rateLimit';
import { staticSite } from './platform/http/staticSite';

export interface AppDeps {
  orders: OrderService;
  /** Бросает ошибку, если база не готова обслуживать запросы. */
  checkReady: () => Promise<void>;
  limiters: Record<'read' | 'write' | 'newSession', RateLimiter>;
  sessionTtlMs: number;
  publicOrigin: string;
  /** Прокси, которым верим в X-Forwarded-For: их адреса или число узлов перед приложением. Пусто — не верим никому. */
  trustedProxies: string[] | number;
  /** Папка со сборкой интерфейса; null — только API. */
  webRoot: string | null;
  logger: LoggerOptions | false;
}

const BODY_LIMIT = 2048;

/** Приложение без listen: тесты обращаются к нему напрямую через `inject`. */
export async function buildApp(deps: AppDeps): Promise<FastifyInstance> {
  const app = Fastify({
    logger: deps.logger,
    logController: new LogController({ disableRequestLogging: true, requestIdLogLabel: 'requestId' }), // своя строка на запрос — ниже
    genReqId: () => randomUUID(),
    trustProxy: trustOf(deps.trustedProxies),
    bodyLimit: BODY_LIMIT,
    frameworkErrors: (error, _request, reply) => {
      setApiHeaders(reply);
      sendProblem(reply, ...describeFrameworkError(error));
    },
  });

  app.addHook('onResponse', async (request, reply) => {
    // маршрут, а не адрес: в адресе может оказаться что угодно
    const level = request.routeOptions.url === '/api/health' && reply.statusCode === 200 ? 'debug' : 'info'; // её дёргают каждые несколько секунд
    request.log[level]({ method: request.method, route: request.routeOptions.url ?? null, status: reply.statusCode, ms: Math.round(reply.elapsedTime) }, 'request');
  });
  app.setNotFoundHandler((_request, reply) => reply.code(404).type('text/plain; charset=utf-8').send('Страница не найдена'));

  await app.register(cookie);
  await app.register(apiRoutes, { prefix: '/api', deps });
  if (deps.webRoot !== null) await app.register(staticSite, { root: deps.webRoot });
  return app;
}

function trustOf(proxies: AppDeps['trustedProxies']) {
  if (typeof proxies === 'number') return (_address: string, hop: number) => hop < proxies;
  return proxies.length > 0 ? proxies : false;
}

async function apiRoutes(api: FastifyInstance, { deps }: { deps: AppDeps }) {
  const { limiters } = deps;
  const limit = (limiter: RateLimiter, request: FastifyRequest) => enforceLimit(limiter, clientKey(request.ip), request.log);

  api.setErrorHandler(handleError);

  api.addHook('onRequest', async (request, reply) => {
    setApiHeaders(reply);
    if (request.method === 'GET' || request.method === 'HEAD') return;
    assertSameOrigin(request, deps.publicOrigin);
    if (!/^application\/json\b/i.test(request.headers['content-type'] ?? '')) {
      throw new AppError('unsupported_media_type', 'Ожидается Content-Type: application/json');
    }
    await limit(limiters.write, request);
  });

  api.get('/health', async () => ({ status: 'ok' }));

  api.get('/ready', async (request) => {
    await limit(limiters.read, request);
    await deps.checkReady();
    return { status: 'ok' };
  });

  await api.register(async (orders) => {
    orders.addHook('onRequest', async (request) => {
      if (request.method === 'GET' || request.method === 'HEAD') await limit(limiters.read, request);
    });
    await orders.register(orderRoutes, { orders: deps.orders, sessionTtlMs: deps.sessionTtlMs, newSessionLimiter: limiters.newSession });
  });

  // явный маршрут: иначе неизвестный адрес API достался бы раздаче статики
  const unknown = async () => {
    throw new AppError('not_found', 'Такого адреса в API нет');
  };
  api.all('/', unknown);
  api.all('/*', unknown);
}

function setApiHeaders(reply: FastifyReply) {
  reply.headers({
    'X-Request-Id': reply.request.id,
    'X-Content-Type-Options': 'nosniff',
    'Referrer-Policy': 'no-referrer',
    'Strict-Transport-Security': 'max-age=31536000',
    'Cross-Origin-Resource-Policy': 'same-origin',
    'Content-Security-Policy': "frame-ancestors 'none'",
    'Cache-Control': 'private, no-store',
  });
}

function handleError(error: unknown, request: FastifyRequest, reply: FastifyReply) {
  if (error instanceof AppError) {
    if (error.code === 'unavailable') request.log.error({ err: error }, 'dependency unavailable');
    return sendProblem(reply, error.code, error.message);
  }
  const [code, title] = describeFrameworkError(error as FastifyError);
  if (code === 'internal') request.log.error({ err: error }, 'unexpected error');
  return sendProblem(reply, code, title);
}

/** Ошибки самого Fastify: разбор тела, адреса, заголовков. */
function describeFrameworkError({ code = '', statusCode = 500 }: FastifyError): ['bad_request' | 'payload_too_large' | 'unsupported_media_type' | 'internal', string] {
  if (code.startsWith('FST_ERR_') || statusCode === 400) {
    if (statusCode === 413) return ['payload_too_large', 'Слишком большой запрос'];
    if (statusCode === 415) return ['unsupported_media_type', 'Ожидается Content-Type: application/json'];
    if (code.startsWith('FST_ERR_CTP_') || code === '') return ['bad_request', 'Тело запроса — не JSON'];
    if (statusCode === 400) return ['bad_request', 'Некорректный запрос'];
  }
  return ['internal', 'Внутренняя ошибка сервера'];
}
