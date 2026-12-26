<script setup lang="ts">
import { computed, ref } from 'vue';
import { formatDayTime } from '@bc/shared';
import type { OrderSnapshot } from '../domain/types';
import BaseButton from './ui/BaseButton.vue';
import InfoSection from './ui/InfoSection.vue';

const props = defineProps<{ s: OrderSnapshot }>();

/** Длинную историю сворачиваем: покупателю важны последние события. */
const PREVIEW = 5;
const expanded = ref(false);
const hiddenCount = computed(() => props.s.history.length - PREVIEW);
const events = computed(() => (expanded.value || hiddenCount.value <= 0 ? props.s.history : props.s.history.slice(0, PREVIEW)));
</script>

<template>
  <InfoSection title="История заявки">
    <ol class="history">
      <li v-for="(e, i) in events" :key="`${e.at}-${i}`" class="history__item">
        <time class="history__time num" :datetime="e.at">{{ formatDayTime(e.at) }}</time>
        <div>
          <p class="history__title">{{ e.title }}</p>
          <p v-if="e.details" class="history__details">{{ e.details }}</p>
        </div>
      </li>
    </ol>
    <BaseButton v-if="hiddenCount > 0" variant="quiet" class="history__more" :aria-expanded="expanded" @click="expanded = !expanded">
      {{ expanded ? 'Свернуть' : `Показать всю историю, ещё ${hiddenCount}` }}
    </BaseButton>
  </InfoSection>
</template>

<style scoped>
.history {
  display: grid;
  gap: var(--sp-3);
}

.history__item {
  display: grid;
  grid-template-columns: 6.5rem 1fr;
  gap: var(--sp-3);
}

/* с увеличенными интервалами дата занимает больше места */
:root[data-vision-spacing='wide'] .history__item {
  grid-template-columns: 8.5rem 1fr;
}

/* крупный текст на узком экране: дата встаёт над событием */
@container (width < 20rem) {
  .history__item,
  :root[data-vision-spacing='wide'] .history__item {
    grid-template-columns: 1fr;
    gap: 0;
  }
}

.history__time {
  color: var(--ink-3);
}

.history__title {
  color: var(--ink-2);
}

.history__item:first-child .history__title {
  font-weight: var(--fw-medium);
  color: var(--ink);
}

.history__details {
  color: var(--ink-3);
}

.history__more {
  justify-self: start;
}
</style>
