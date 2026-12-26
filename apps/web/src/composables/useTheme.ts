import { nextTick, onScopeDispose, readonly, ref } from 'vue';

export type Theme = 'light' | 'dark';

/** Тот же ключ читает public/theme.js до первой отрисовки. */
export const THEME_KEY = 'bc-theme';

function readSaved(): Theme | null {
  try {
    const saved = localStorage.getItem(THEME_KEY);
    return saved === 'light' || saved === 'dark' ? saved : null;
  } catch {
    return null;
  }
}

/** Храним только отличие от системы: совпал выбор с системой — снова следуем за ней. */
function save(theme: Theme, system: Theme) {
  try {
    if (theme === system) localStorage.removeItem(THEME_KEY);
    else localStorage.setItem(THEME_KEY, theme);
  } catch {
    // без хранилища выбор действует до перезагрузки
  }
}

/** Светлая или тёмная тема: по умолчанию как в системе, переключатель запоминает выбор. */
export function useTheme() {
  const query = window.matchMedia('(prefers-color-scheme: dark)');
  const system = (): Theme => (query.matches ? 'dark' : 'light');
  const theme = ref<Theme>(readSaved() ?? system());

  function paint() {
    const root = document.documentElement;
    root.dataset.theme = theme.value;
    root.style.colorScheme = theme.value;
    // цвет рамки мобильного браузера продолжает верх страницы
    const top = getComputedStyle(root).getPropertyValue('--demo-bg').trim();
    if (top) document.querySelector('meta[name="theme-color"]')?.setAttribute('content', top);
  }

  /** Вся страница меняется разом: собственные переходы кнопок и ссылок на это время выключены. */
  function set(next: Theme) {
    if (next === theme.value) return;
    const root = document.documentElement;
    const update = () => {
      theme.value = next;
      paint();
      return nextTick();
    };
    root.dataset.themeSwitching = '';
    const done = () => delete root.dataset.themeSwitching;
    if (document.startViewTransition && !window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
      document.startViewTransition(update).finished.then(done, done);
    } else {
      void update().then(() => requestAnimationFrame(done));
    }
  }

  function choose(next: Theme) {
    save(next, system());
    set(next);
  }

  const toggle = () => choose(theme.value === 'dark' ? 'light' : 'dark');

  const sync = () => set(readSaved() ?? system());
  const onStorage = (e: StorageEvent) => {
    if (e.key === THEME_KEY || e.key === null) sync(); // тему сменили в соседней вкладке
  };
  query.addEventListener('change', sync);
  window.addEventListener('storage', onStorage);
  onScopeDispose(() => {
    query.removeEventListener('change', sync);
    window.removeEventListener('storage', onStorage);
  });
  paint();

  return { theme: readonly(theme), choose, toggle };
}
