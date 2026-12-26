import { onScopeDispose, shallowRef } from 'vue';

export interface Toast {
  id: number;
  text: string;
  tone: 'info' | 'error';
}

/** Короткое уведомление о результате действия; регион объявлен как aria-live. Ошибки висят дольше. */
export function useToast(durationMs = 4500) {
  const toast = shallowRef<Toast | null>(null);
  let timer: number | undefined;
  let id = 0;

  function showToast(text: string, tone: Toast['tone'] = 'info') {
    window.clearTimeout(timer);
    toast.value = { id: ++id, text, tone };
    // в режиме для слабовидящих на чтение даём вдвое больше времени
    const pace = document.documentElement.dataset.vision ? 2 : 1;
    timer = window.setTimeout(() => (toast.value = null), durationMs * pace * (tone === 'error' ? 1.6 : 1));
  }

  onScopeDispose(() => window.clearTimeout(timer));
  return { toast, showToast };
}
