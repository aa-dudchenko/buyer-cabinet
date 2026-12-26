import type { Decision, DemoActionId, OrderState, Problem, ScenarioId } from '@bc/shared';

/**
 * Откуда берётся заявка и кто выполняет действия. Две реализации с одними правилами:
 * http — сервер с PostgreSQL (источник правды), local — та же машина состояний прямо в браузере.
 */
export interface OrderBackend {
  readonly mode: 'live' | 'local';
  load(): Promise<OrderState>;
  answerDecision(current: OrderState, answer: Decision): Promise<OrderState>;
  reportPayment(current: OrderState): Promise<OrderState>;
  demoAction(current: OrderState, action: DemoActionId): Promise<OrderState>;
  demoScenario(scenario: ScenarioId, current: OrderState): Promise<OrderState>;
  invoiceHref(invoiceNumber: string): string;
}

/** `offline` — ответа нет вовсе или он не от нашего API; остальные коды присылает сервер. */
export class BackendError extends Error {
  readonly code: string;
  constructor(code: string, message: string) {
    super(message);
    this.name = 'BackendError';
    this.code = code;
  }
}

export const offline = () => new BackendError('offline', 'Нет связи с сервером. Проверьте соединение и повторите');

/** Тело ответа с ошибкой → BackendError. Не наш формат значит, что отвечал не наш сервер. */
export function toBackendError(body: unknown): BackendError {
  const problem = body as Partial<Problem> | null;
  return problem?.code ? new BackendError(problem.code, problem.title ?? 'Не удалось выполнить действие') : offline();
}

/** Путь из данных (/materials/x.pdf) → URL относительно места публикации сборки. */
export const assetUrl = (path: string) => `${import.meta.env.BASE_URL}${path.replace(/^\/+/, '')}`;
