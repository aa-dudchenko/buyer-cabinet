import { inject, onScopeDispose, provide, shallowRef, type InjectionKey } from 'vue';

export interface Toast {
  id: number;
  text: string;
  tone: 'info' | 'error';
}

export type Notify = (text: string, tone?: Toast['tone']) => void;
const NOTIFY: InjectionKey<Notify> = Symbol('notify');

/** Уведомление из любого компонента, без передачи событий через весь экран. */
export const provideNotify = (notify: Notify) => provide(NOTIFY, notify);
export const useNotify = (): Notify => inject(NOTIFY, () => {});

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
