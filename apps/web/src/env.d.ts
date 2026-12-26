/// <reference types="vite/client" />

interface ImportMetaEnv {
  /** `off` — сборка без сервера (GitHub Pages): сразу локальный режим, без запросов к /api. */
  readonly VITE_API?: 'off';
}
