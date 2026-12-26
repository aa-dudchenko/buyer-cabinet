// Тема и режим для слабовидящих выбираются до первой отрисовки, чтобы страница не мигала. Отдельный файл, а не код в HTML: этого требует CSP.
// Дальше ими управляют src/composables/useTheme.ts и useVision.ts, ключи хранилища у них общие.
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

  try {
    var vision = JSON.parse(localStorage.getItem('bc-vision'));
    if (vision && ['125', '150', '200'].includes(vision.size)) {
      document.documentElement.dataset.vision = vision.size;
      document.documentElement.dataset.visionSpacing = vision.spacing === 'wide' ? 'wide' : 'normal';
    }
  } catch {
    // настройка повреждена — обычная версия
  }
})();
