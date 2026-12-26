import { DomainError, INVOICE_PDF_PATH, ORDER_NUMBER, SOURCE_SCENARIO, buildScenario, decide, demoCommand, type Command, type CommandContext, type OrderState } from '@bc/shared';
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

function run(current: OrderState, command: Command | null, actor: CommandContext['actor']): OrderState {
  if (!command) throw new BackendError('invalid_transition', 'Это действие сейчас недоступно');
  try {
    return save(decide(current, command, { actor, now: new Date().toISOString() }));
  } catch (e) {
    if (e instanceof DomainError) throw new BackendError(e.code, e.message);
    throw e;
  }
}

/** Работает без сервера: на статическом хостинге и когда API недоступен. */
export const localBackend: OrderBackend = {
  mode: 'local',
  load: async () => read() ?? buildScenario(SOURCE_SCENARIO),
  answerDecision: async (current, answer) => run(current, { type: 'answer_decision', answer }, 'buyer'),
  reportPayment: async (current) => run(current, { type: 'report_payment' }, 'buyer'),
  demoAction: async (current, action) => run(current, demoCommand(current, action), 'manager'),
  demoScenario: async (scenario, current) => save({ ...buildScenario(scenario), version: current.version + 1 }),
  invoiceHref: () => assetUrl(INVOICE_PDF_PATH),
};
