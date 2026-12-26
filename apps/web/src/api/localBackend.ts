import { DomainError, INVOICE_PDF_PATH, ORDER_NUMBER, SOURCE_SCENARIO, applyOperation, buildScenario, type Operation, type OrderState } from '@bc/shared';
import { BackendError, assetUrl, type OrderBackend } from './backend';

const STORAGE_KEY = 'bc-order-v1';

function read(): OrderState | null {
  try {
    const saved = JSON.parse(sessionStorage.getItem(STORAGE_KEY) ?? 'null') as OrderState | null;
    return saved?.number === ORDER_NUMBER && Array.isArray(saved.items) && Array.isArray(saved.events) ? saved : null;
  } catch {
    return null; // хранилище запрещено или повреждено — начинаем с учебных данных
  }
}

function save(state: OrderState): OrderState {
  try {
    sessionStorage.setItem(STORAGE_KEY, JSON.stringify(state));
  } catch {
    // без хранилища демо работает до перезагрузки страницы
  }
  return state;
}

/** Есть ли в этой вкладке действия, которых нет на сервере. */
export const hasLocalOrder = () => read() !== null;

export function forgetLocalOrder() {
  try {
    sessionStorage.removeItem(STORAGE_KEY);
  } catch {
    // хранилище запрещено — забывать нечего
  }
}

function run(current: OrderState, operation: Operation): OrderState {
  try {
    return save(applyOperation(current, operation, new Date().toISOString()));
  } catch (e) {
    if (e instanceof DomainError) throw new BackendError(e.code, e.message);
    throw e;
  }
}

/** Работает без сервера: на статическом хостинге и когда API недоступен. */
export const localBackend: OrderBackend = {
  mode: 'local',
  load: async () => read() ?? buildScenario(SOURCE_SCENARIO),
  answerDecision: async (current, answer) => run(current, { kind: 'buyer', command: { type: 'answer_decision', answer } }),
  reportPayment: async (current) => run(current, { kind: 'buyer', command: { type: 'report_payment' } }),
  demoAction: async (current, action) => run(current, { kind: 'demo_action', action }),
  demoScenario: async (scenario, current) => run(current, { kind: 'demo_scenario', scenario }),
  invoiceHref: () => assetUrl(INVOICE_PDF_PATH),
};
