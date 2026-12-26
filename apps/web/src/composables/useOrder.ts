import { availableDemoActions, isScenarioId, scenarioOf, type Decision, type DemoActionId, type OrderState, type ScenarioId } from '@bc/shared';
import { computed, onScopeDispose, readonly, ref, shallowRef } from 'vue';
import { BackendError, type OrderBackend } from '../api/backend';
import { httpBackend } from '../api/httpBackend';
import { forgetLocalOrder, hasLocalOrder, localBackend } from '../api/localBackend';
import { toSnapshot } from '../domain/snapshot';
import type { Notify } from './useToast';

const STATE_PARAM = 'state';
const REFRESH_AFTER_MS = 10_000;
/** Сервер есть, но обслужить не может — продолжаем демо в браузере. */
const FALLBACK_CODES = new Set(['offline', 'unavailable', 'internal', 'demo_capacity']);

export function useOrder(notify: Notify, preferred: OrderBackend = import.meta.env.VITE_API === 'off' ? localBackend : httpBackend) {
  const backend = shallowRef(preferred);
  const state = shallowRef<OrderState | null>(null);
  const pending = ref(false);
  /** До применения ?state=… ничего не рисуем: иначе мелькнёт чужое состояние. */
  const booted = ref(false);
  let syncedAt = 0;
  let mutations = 0;
  let refreshing = false;

  const snapshot = computed(() => (booted.value && state.value ? toSnapshot(state.value, backend.value.invoiceHref) : null));
  const scenario = computed(() => (state.value ? scenarioOf(state.value) : null));
  const demoActions = computed(() => (state.value ? availableDemoActions(state.value) : []));

  function accept(next: OrderState) {
    state.value = next;
    syncedAt = Date.now();
  }

  async function start() {
    // Действия, сделанные без сервера, есть только в этой вкладке. Терять их при перезагрузке нельзя: вернуться к серверу решает посетитель
    if (hasLocalOrder()) backend.value = localBackend;
    try {
      accept(await backend.value.load());
    } catch {
      backend.value = localBackend;
      accept(await localBackend.load());
    }
    await applyStateParam();
    booted.value = true;
  }

  /** Ссылка ?state=… применяется один раз. Не вышло (например, лимит запросов) — остаётся в адресе, чтобы сработала перезагрузка. */
  async function applyStateParam() {
    const requested = new URL(window.location.href).searchParams.get(STATE_PARAM);
    if (isScenarioId(requested) && requested !== scenario.value) await goTo(requested);
    else dropStateParam();
  }

  /** После любого действия параметр в адресе уже вреден: перезагрузка стёрла бы сделанное. */
  function dropStateParam() {
    const url = new URL(window.location.href);
    if (!url.searchParams.has(STATE_PARAM)) return;
    url.searchParams.delete(STATE_PARAM);
    window.history.replaceState(null, '', url);
  }

  /** Одно действие за раз: повторный клик, пока ждём ответ, игнорируется. */
  async function mutate(run: (b: OrderBackend, current: OrderState) => Promise<OrderState>, canFallBack: (code: string) => boolean): Promise<boolean> {
    if (pending.value || !state.value) return false;
    pending.value = true;
    mutations++;
    try {
      accept(await run(backend.value, state.value));
      dropStateParam();
      return true;
    } catch (e) {
      const { code, message } = e instanceof BackendError ? e : new BackendError('unknown', 'Что-то пошло не так. Обновите страницу');
      if (backend.value.mode === 'live' && canFallBack(code)) {
        backend.value = localBackend;
        pending.value = false;
        return await mutate(run, canFallBack); // второй раз сюда не попадём: режим уже локальный
      }
      if (code === 'version_conflict' || code === 'invalid_transition') {
        await reload();
        notify('Заявка успела измениться — показываем актуальное состояние', 'error');
      } else {
        notify(message, 'error');
      }
      return false;
    } finally {
      pending.value = false;
    }
  }

  async function reload() {
    try {
      accept(await backend.value.load());
    } catch {
      // остаёмся на последнем известном состоянии
    }
  }

  // Действия покупателя при сбое связи молча в браузер не уводим: он должен знать, что ответ не дошёл
  const onlyCapacity = (code: string) => code === 'demo_capacity';
  const anyOutage = (code: string) => FALLBACK_CODES.has(code);

  const answer = (value: Decision) => mutate((b, s) => b.answerDecision(s, value), onlyCapacity);
  const reportPayment = () => mutate((b, s) => b.reportPayment(s), onlyCapacity);
  const act = (action: DemoActionId) => mutate((b, s) => b.demoAction(s, action), anyOutage);
  const goTo = (id: ScenarioId) => mutate((b, s) => b.demoScenario(id, s), anyOutage);

  /** Вернулись на вкладку — подтягиваем изменения из других вкладок. */
  async function refresh() {
    if (document.visibilityState !== 'visible' || backend.value.mode !== 'live' || pending.value || refreshing || Date.now() - syncedAt < REFRESH_AFTER_MS) return;
    refreshing = true;
    const seen = mutations;
    try {
      const fresh = await backend.value.load();
      if (seen === mutations) accept(fresh); // пока ждали, покупатель успел что-то сделать — ответ устарел
    } catch {
      // фоновое обновление не должно мешать работе
    } finally {
      refreshing = false;
    }
  }

  async function reconnect() {
    if (pending.value) return;
    pending.value = true;
    try {
      const fresh = await preferred.load();
      backend.value = preferred;
      accept(fresh);
      notify(hasLocalOrder() ? 'Связь с сервером восстановлена. Показываем заявку с сервера: сделанное в браузере на неё не переносится' : 'Связь с сервером восстановлена');
      forgetLocalOrder();
    } catch {
      notify('Сервер пока недоступен — продолжаем в браузере', 'error');
    } finally {
      pending.value = false;
    }
  }

  document.addEventListener('visibilitychange', refresh);
  onScopeDispose(() => document.removeEventListener('visibilitychange', refresh));
  const ready = start();

  return {
    snapshot,
    scenario,
    demoActions,
    pending: readonly(pending),
    mode: computed(() => backend.value.mode),
    canReconnect: computed(() => preferred.mode === 'live' && backend.value.mode === 'local'),
    ready,
    answer,
    reportPayment,
    act,
    goTo,
    reconnect,
    refresh,
  };
}
