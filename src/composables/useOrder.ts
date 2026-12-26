import { onScopeDispose, ref, shallowRef } from 'vue';
import { fetchOrder } from '../api/orderApi';
import type { OrderDto } from '../domain/types';

/** Загрузка заявки: данные, ошибка, повтор. Незавершённый запрос отменяется при уходе со страницы. */
export function useOrder(number: string) {
  const order = shallowRef<OrderDto | null>(null);
  const error = ref<string | null>(null);
  let controller: AbortController | null = null;

  async function load() {
    controller?.abort();
    controller = new AbortController();
    const { signal } = controller;
    error.value = null;
    try {
      order.value = await fetchOrder(number, signal);
    } catch (e) {
      if (!signal.aborted) error.value = e instanceof Error ? e.message : 'Не удалось загрузить заявку';
    }
  }

  onScopeDispose(() => controller?.abort());
  void load();

  return { order, error, reload: load };
}
