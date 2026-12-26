import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { effectScope } from 'vue';
import { THEME_KEY, useTheme } from './useTheme';

let systemDark = false;
let onSystemChange = () => {};
let scope = effectScope();

beforeEach(() => {
  localStorage.clear();
  systemDark = false;
  scope = effectScope();
  vi.stubGlobal('matchMedia', (q: string) => ({
    get matches() {
      return q.includes('color-scheme') && systemDark;
    },
    addEventListener: (_: string, fn: () => void) => (onSystemChange = fn),
    removeEventListener: () => {},
  }));
});
afterEach(() => {
  scope.stop();
  vi.unstubAllGlobals();
});
const open = () => scope.run(() => useTheme())!;

it('без выбора тема следует за системой, в том числе на лету', () => {
  const { theme } = open();
  expect(theme.value).toBe('light');
  systemDark = true;
  onSystemChange();
  expect(theme.value).toBe('dark');
  expect(document.documentElement.dataset.theme).toBe('dark');
});

it('выбор сохраняется и сильнее системы; возврат к теме системы стирает его', () => {
  const { theme, toggle } = open();
  toggle();
  expect(theme.value).toBe('dark');
  expect(localStorage.getItem(THEME_KEY)).toBe('dark');
  onSystemChange();
  expect(theme.value).toBe('dark');
  toggle();
  expect(localStorage.getItem(THEME_KEY)).toBeNull();
});

it('мусор в хранилище игнорируется', () => {
  localStorage.setItem(THEME_KEY, 'pink');
  expect(open().theme.value).toBe('light');
});
