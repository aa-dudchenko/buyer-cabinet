import { onScopeDispose, readonly, ref } from 'vue';

export const VISION_SIZES = ['125', '150', '200'] as const;
export type VisionSize = (typeof VISION_SIZES)[number];

export interface VisionSettings {
  /** Размер текста в процентах от обычного. */
  size: VisionSize;
  spacing: 'normal' | 'wide';
}

/** Тот же ключ читает public/theme.js до первой отрисовки. */
export const VISION_KEY = 'bc-vision';
const DEFAULTS: VisionSettings = { size: '150', spacing: 'normal' };

function read(): VisionSettings | null {
  try {
    const saved = JSON.parse(localStorage.getItem(VISION_KEY) ?? 'null') as Partial<VisionSettings> | null;
    if (!saved || !VISION_SIZES.includes(saved.size as VisionSize)) return null;
    return { size: saved.size as VisionSize, spacing: saved.spacing === 'wide' ? 'wide' : 'normal' };
  } catch {
    return null; // хранилище запрещено или повреждено — обычная версия
  }
}

function write(settings: VisionSettings | null) {
  try {
    if (settings) localStorage.setItem(VISION_KEY, JSON.stringify(settings));
    else localStorage.removeItem(VISION_KEY);
  } catch {
    // без хранилища режим действует до перезагрузки
  }
}

/** Режим для слабовидящих. Цвета в нём задаёт тема (useTheme), здесь — размер текста и интервалы. */
export function useVision() {
  const settings = ref<VisionSettings | null>(read());

  function paint() {
    const { dataset } = document.documentElement;
    if (settings.value) {
      dataset.vision = settings.value.size;
      dataset.visionSpacing = settings.value.spacing;
    } else {
      delete dataset.vision;
      delete dataset.visionSpacing;
    }
  }

  function set(next: VisionSettings | null) {
    settings.value = next;
    write(next);
    paint();
  }

  const toggle = () => set(settings.value ? null : { ...DEFAULTS });
  const change = (part: Partial<VisionSettings>) => set({ ...(settings.value ?? DEFAULTS), ...part });

  const onStorage = (e: StorageEvent) => {
    if (e.key !== VISION_KEY && e.key !== null) return;
    settings.value = read(); // настройки сменили в соседней вкладке
    paint();
  };
  window.addEventListener('storage', onStorage);
  onScopeDispose(() => window.removeEventListener('storage', onStorage));
  paint();

  return { vision: readonly(settings), toggle, change };
}
