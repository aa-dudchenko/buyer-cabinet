import { onScopeDispose, shallowRef } from 'vue';

export interface Toast {
  id: number;
  text: string;
}

/** Короткое уведомление о результате действия покупателя; сам регион объявлен как aria-live. */
export function useToast(durationMs = 4500) {
  const toast = shallowRef<Toast | null>(null);
  let timer: number | undefined;

  function showToast(text: string) {
    window.clearTimeout(timer);
    toast.value = { id: Date.now(), text };
    timer = window.setTimeout(() => (toast.value = null), durationMs);
  }

  onScopeDispose(() => window.clearTimeout(timer));
  return { toast, showToast };
}
