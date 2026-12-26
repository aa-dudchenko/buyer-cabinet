import { ORDER_NUMBER, type DecisionRequest, type DemoActionRequest, type DemoScenarioRequest, type OrderResponse, type OrderState, type PaymentReportRequest, type Problem } from '@bc/shared';
import { BackendError, assetUrl, type OrderBackend } from './backend';

const ORDER = assetUrl(`api/orders/${ORDER_NUMBER}`);
const DEMO = assetUrl(`api/demo/orders/${ORDER_NUMBER}`);
const TIMEOUT_MS = 8000;
const RETRY_DELAY_MS = 600;

const OFFLINE = () => new BackendError('offline', 'Нет связи с сервером. Проверьте соединение и повторите');

async function once(url: string, init: RequestInit): Promise<OrderState> {
  let response: Response;
  let body: unknown;
  try {
    response = await fetch(url, { ...init, credentials: 'same-origin', signal: AbortSignal.timeout(TIMEOUT_MS) });
    body = await response.json();
  } catch {
    throw OFFLINE(); // сеть, таймаут или HTML вместо JSON — например, статический хостинг без API
  }
  if (!response.ok) {
    const problem = body as Partial<Problem> | null;
    if (!problem?.code) throw OFFLINE();
    throw new BackendError(problem.code, problem.title ?? 'Не удалось выполнить действие');
  }
  const order = (body as Partial<OrderResponse> | null)?.order;
  if (!order || order.number !== ORDER_NUMBER || !Array.isArray(order.items) || !Array.isArray(order.events)) throw OFFLINE();
  return order;
}

/** Один автоматический повтор при сбое. Для POST это безопасно: ключ идемпотентности тот же. */
async function request(url: string, init: RequestInit = {}): Promise<OrderState> {
  try {
    return await once(url, init);
  } catch (e) {
    if (!(e instanceof BackendError) || !['offline', 'unavailable'].includes(e.code)) throw e;
    await new Promise((resolve) => setTimeout(resolve, RETRY_DELAY_MS));
    return once(url, init);
  }
}

const post = (url: string, body: DecisionRequest | PaymentReportRequest | DemoActionRequest | DemoScenarioRequest) =>
  request(url, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'Idempotency-Key': crypto.randomUUID() },
    body: JSON.stringify(body),
  });

export const httpBackend: OrderBackend = {
  mode: 'live',
  load: () => request(ORDER),
  answerDecision: ({ version }, answer) => post(`${ORDER}/decision`, { answer, expectedVersion: version }),
  reportPayment: ({ version }) => post(`${ORDER}/payment-report`, { expectedVersion: version }),
  demoAction: ({ version }, action) => post(`${DEMO}/actions`, { action, expectedVersion: version }),
  demoScenario: (scenario) => post(`${DEMO}/scenario`, { scenario }),
  invoiceHref: (invoiceNumber) => `${ORDER}/invoices/${encodeURIComponent(invoiceNumber)}/pdf`,
};
