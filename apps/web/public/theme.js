// Тема выбирается до первой отрисовки, чтобы страница не мигала светлым. Отдельный файл, а не код в HTML: этого требует CSP.
// Дальше темой управляет src/composables/useTheme.ts, ключ хранилища у них общий.
(function () {
  var saved = null;
  try {
    saved = localStorage.getItem('bc-theme');
  } catch {
    // хранилище запрещено — берём тему системы
  }
  var dark = saved === 'dark' || (saved !== 'light' && matchMedia('(prefers-color-scheme: dark)').matches);
  document.documentElement.dataset.theme = dark ? 'dark' : 'light';
  document.documentElement.style.colorScheme = dark ? 'dark' : 'light';
})();
