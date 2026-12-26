<script setup lang="ts">
import type { Theme } from '../composables/useTheme';
import { VISION_SIZES, type VisionSettings } from '../composables/useVision';
import ChoiceGroup from './ui/ChoiceGroup.vue';
import DisclosureBlock from './ui/DisclosureBlock.vue';

/** Настройки режима для слабовидящих. `open` — раскрыты ли при появлении. */
defineProps<{ settings: Readonly<VisionSettings>; theme: Theme; open: boolean }>();
const emit = defineEmits<{ change: [part: Partial<VisionSettings>]; theme: [value: Theme] }>();

const SIZES = VISION_SIZES.map((value) => ({ value, label: `${value}%` }));
const COLORS = [
  { value: 'light', label: 'Чёрным по белому' },
  { value: 'dark', label: 'Белым по чёрному' },
] as const;
const SPACING = [
  { value: 'normal', label: 'Обычные' },
  { value: 'wide', label: 'Увеличенные' },
] as const;
</script>

<template>
  <section class="vision" aria-label="Настройки для слабовидящих">
    <DisclosureBlock title="Настройки отображения" :open="open">
      <div class="vision__groups">
        <ChoiceGroup legend="Размер текста" :options="SIZES" :model-value="settings.size" @update:model-value="emit('change', { size: $event })" />
        <ChoiceGroup legend="Цвета" :options="COLORS" :model-value="theme" @update:model-value="emit('theme', $event)" />
        <ChoiceGroup legend="Интервалы" :options="SPACING" :model-value="settings.spacing" @update:model-value="emit('change', { spacing: $event })" />
      </div>
    </DisclosureBlock>
  </section>
</template>

<style scoped>
.vision {
  max-width: var(--page-max);
  margin: 0 auto;
  padding: 0 var(--gutter);
}

.vision__groups {
  display: flex;
  flex-wrap: wrap;
  gap: var(--sp-3) var(--sp-7);
  padding: var(--sp-2) 0 var(--sp-4);
}
</style>
