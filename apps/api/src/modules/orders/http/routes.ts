import type { OrderResponse } from '@bc/shared';
import type { FastifyInstance, FastifyReply, FastifyRequest } from 'fastify';
import { clientKey } from '../../../platform/http/clientKey';
import { enforceLimit, type RateLimiter } from '../../../platform/http/rateLimit';
import { prepareSession, readSessionId } from '../../sessions/cookie';
import type { Operation, OrderService } from '../application/orderService';
import { DecisionBody, DemoActionBody, DemoScenarioBody, PaymentReportBody, parseBody, parseIdempotencyKey } from './schemas';

interface OrderRoutesOptions {
  orders: OrderService;
  sessionTtlMs: number;
  newSessionLimiter: RateLimiter;
}

type OrderRequest = FastifyRequest<{ Params: { number: string } }>;

export async function orderRoutes(api: FastifyInstance, { orders, sessionTtlMs, newSessionLimiter }: OrderRoutesOptions) {
  /* ─────────────── Покупатель ─────────────── */

  api.get<{ Params: { number: string } }>('/orders/:number', async (request): Promise<OrderResponse> => {
    return { order: await orders.view(readSessionId(request), request.params.number) };
  });

  api.post('/orders/:number/decision', async (request: OrderRequest, reply) => {
    const { answer, expectedVersion } = parseBody(DecisionBody, request.body);
    return execute(request, reply, { kind: 'buyer', command: { type: 'answer_decision', answer }, expectedVersion });
  });

  api.post('/orders/:number/payment-report', async (request: OrderRequest, reply) => {
    const { expectedVersion } = parseBody(PaymentReportBody, request.body);
    return execute(request, reply, { kind: 'buyer', command: { type: 'report_payment' }, expectedVersion });
  });

  api.get<{ Params: { number: string; invoice: string } }>('/orders/:number/invoices/:invoice/pdf', async (request, reply) => {
    const { number, content } = await orders.invoicePdf(readSessionId(request), request.params.number, request.params.invoice);
    return reply.type('application/pdf').header('Content-Disposition', `inline; filename="invoice-${number}.pdf"`).send(content);
  });

  /* ─────────────── Демо: действия «за менеджера» над своей копией заявки ─────────────── */

  api.post('/demo/orders/:number/actions', async (request: OrderRequest, reply) => {
    const { action, expectedVersion } = parseBody(DemoActionBody, request.body);
    return execute(request, reply, { kind: 'demo_action', action, expectedVersion });
  });

  api.post('/demo/orders/:number/scenario', async (request: OrderRequest, reply) => {
    const { scenario } = parseBody(DemoScenarioBody, request.body);
    return execute(request, reply, { kind: 'demo_scenario', scenario });
  });

  async function execute(request: OrderRequest, reply: FastifyReply, operation: Operation): Promise<OrderResponse> {
    let opened: ReturnType<typeof prepareSession> | undefined;
    const { order, replayed } = await orders.execute({
      sessionId: readSessionId(request),
      number: request.params.number,
      operation,
      idempotencyKey: parseIdempotencyKey(request.headers['idempotency-key']),
      openSession: async () => {
        await enforceLimit(newSessionLimiter, clientKey(request.ip), request.log);
        opened = prepareSession(sessionTtlMs);
        return opened.id;
      },
    });
    opened?.writeCookie(reply);
    if (replayed) reply.header('Idempotent-Replayed', 'true');
    return { order };
  }
}
