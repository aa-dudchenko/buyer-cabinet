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
    timer = window.setTimeout(() => (toast.value = null), tone === 'error' ? durationMs * 1.6 : durationMs);
  }

  onScopeDispose(() => window.clearTimeout(timer));
  return { toast, showToast };
}
