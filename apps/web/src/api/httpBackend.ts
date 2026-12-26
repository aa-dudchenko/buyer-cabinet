import { ORDER_NUMBER, type DecisionRequest, type DemoActionRequest, type DemoScenarioRequest, type OrderResponse, type OrderState, type PaymentReportRequest } from '@bc/shared';
import { BackendError, assetUrl, offline, toBackendError, type OrderBackend } from './backend';

const ORDER = assetUrl(`api/orders/${ORDER_NUMBER}`);
const DEMO = assetUrl(`api/demo/orders/${ORDER_NUMBER}`);
const WRITE_TIMEOUT_MS = 8000;
/** На чтение вместе с повтором: дольше человек перед пустой страницей не ждёт, заявка откроется в браузере. */
const READ_BUDGET_MS = 6000;
const RETRY_DELAY_MS = 600;

async function once(url: string, init: RequestInit, signal: AbortSignal): Promise<OrderState> {
  let response: Response;
  let body: unknown;
  try {
    response = await fetch(url, { ...init, credentials: 'same-origin', signal });
    body = await response.json();
  } catch {
    throw offline(); // сеть, таймаут или HTML вместо JSON — например, статический хостинг без API
  }
  if (!response.ok) throw toBackendError(body);
  const order = (body as Partial<OrderResponse> | null)?.order;
  if (!order || order.number !== ORDER_NUMBER || !Array.isArray(order.items) || !Array.isArray(order.events)) throw offline();
  return order;
}

/** Один автоматический повтор при сбое. Для POST это безопасно: ключ идемпотентности тот же. */
async function request(url: string, init: RequestInit, timeout: () => AbortSignal): Promise<OrderState> {
  try {
    return await once(url, init, timeout());
  } catch (e) {
    if (!(e instanceof BackendError) || !['offline', 'unavailable'].includes(e.code)) throw e;
    await new Promise((resolve) => setTimeout(resolve, RETRY_DELAY_MS));
    const signal = timeout();
    if (signal.aborted) throw e;
    return once(url, init, signal);
  }
}

/**
 * Действия из разных вкладок идут по очереди. Cookie сессии появляется с ответом на первое действие: без очереди
 * две вкладки завели бы две сессии, и одна продолжала бы показывать заявку, которой у посетителя уже нет.
 */
function inTurn(run: () => Promise<OrderState>): Promise<OrderState> {
  const locks = navigator.locks as LockManager | undefined; // нет в старых браузерах
  return locks ? locks.request('bc-order', run) : run();
}

const post = (url: string, body: DecisionRequest | PaymentReportRequest | DemoActionRequest | DemoScenarioRequest) =>
  inTurn(() =>
    request(
      url,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'Idempotency-Key': crypto.randomUUID() },
        body: JSON.stringify(body),
      },
      () => AbortSignal.timeout(WRITE_TIMEOUT_MS),
    ),
  );

export const httpBackend: OrderBackend = {
  mode: 'live',
  load: () => {
    const budget = AbortSignal.timeout(READ_BUDGET_MS);
    return request(ORDER, {}, () => budget);
  },
  answerDecision: ({ version }, answer) => post(`${ORDER}/decision`, { answer, expectedVersion: version }),
  reportPayment: ({ version }) => post(`${ORDER}/payment-report`, { expectedVersion: version }),
  demoAction: ({ version }, action) => post(`${DEMO}/actions`, { action, expectedVersion: version }),
  demoScenario: (scenario) => post(`${DEMO}/scenario`, { scenario }),
  invoiceHref: (invoiceNumber) => `${ORDER}/invoices/${encodeURIComponent(invoiceNumber)}/pdf`,
};
