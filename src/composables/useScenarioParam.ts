import { onScopeDispose, readonly, ref } from 'vue';
import { SOURCE_SCENARIO, isScenarioId, type ScenarioId } from '../domain/scenarios';

const PARAM = 'state';

function readFromUrl(): ScenarioId {
  const value = new URLSearchParams(window.location.search).get(PARAM);
  return isScenarioId(value) ? value : SOURCE_SCENARIO;
}

/**
 * Демо-состояние хранится в URL (?state=…) — ссылкой на конкретное состояние можно поделиться.
 * Router ради одного query-параметра не нужен: страница одна.
 */
export function useScenarioParam() {
  const scenario = ref<ScenarioId>(readFromUrl());

  function setScenario(id: ScenarioId) {
    const url = new URL(window.location.href);
    if (id === SOURCE_SCENARIO) url.searchParams.delete(PARAM);
    else url.searchParams.set(PARAM, id);
    window.history.replaceState(null, '', url);
    scenario.value = id;
  }

  const onPopState = () => (scenario.value = readFromUrl());
  window.addEventListener('popstate', onPopState);
  onScopeDispose(() => window.removeEventListener('popstate', onPopState));

  return { scenario: readonly(scenario), setScenario };
}
