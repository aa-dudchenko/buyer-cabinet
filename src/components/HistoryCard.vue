<script setup lang="ts">
import { ChevronDown } from '@lucide/vue';
import { computed, ref } from 'vue';
import { formatDayTime } from '../domain/format';
import type { OrderSnapshot } from '../domain/types';

const props = defineProps<{ s: OrderSnapshot }>();

/** Длинную историю сворачиваем: покупателю важны последние события. */
const PREVIEW = 5;
const expanded = ref(false);
const hiddenCount = computed(() => props.s.history.length - PREVIEW);
const events = computed(() => (expanded.value || hiddenCount.value <= 0 ? props.s.history : props.s.history.slice(0, PREVIEW)));
</script>

<template>
  <section class="card card-pad info-card" aria-labelledby="history-title">
    <h2 id="history-title" class="section-title">История заявки</h2>
    <ol class="history">
      <li
        v-for="(e, i) in events"
        :key="`${e.at}-${i}`"
        class="history__item"
        :class="{ 'is-latest': i === 0, 'is-buyer': e.byBuyer }"
      >
        <span class="history__dot" aria-hidden="true" />
        <div>
          <p class="history__title">
            {{ e.title }}
            <span v-if="e.byBuyer" class="history__who">вы</span>
          </p>
          <p v-if="e.details" class="history__details">{{ e.details }}</p>
          <time class="history__time" :datetime="e.at">{{ formatDayTime(e.at) }}</time>
        </div>
      </li>
    </ol>
    <button
      v-if="hiddenCount > 0"
      type="button"
      class="btn btn-ghost btn-sm history__more"
      :aria-expanded="expanded"
      @click="expanded = !expanded"
    >
      {{ expanded ? 'Свернуть' : `Показать всю историю · ещё ${hiddenCount}` }}
      <ChevronDown :size="16" aria-hidden="true" :class="{ 'is-flipped': expanded }" />
    </button>
  </section>
</template>

<style scoped>
.history {
  margin: 4px 0 0;
  padding: 0;
  list-style: none;
}

.history__item {
  position: relative;
  display: flex;
  gap: 14px;
  padding-bottom: 16px;
}

.history__item:last-child {
  padding-bottom: 0;
}

.history__item:not(:last-child)::before {
  content: '';
  position: absolute;
  left: 5px;
  top: 16px;
  bottom: 0;
  width: 2px;
  background: var(--border);
}

.history__dot {
  width: 12px;
  height: 12px;
  margin-top: 5px;
  border-radius: 50%;
  background: var(--surface);
  border: 2px solid var(--border-strong);
  flex: none;
}

.history__item.is-latest .history__dot {
  border-color: var(--primary);
  background: var(--primary);
  box-shadow: 0 0 0 4px var(--primary-soft);
}

.history__item.is-buyer .history__dot {
  border-color: var(--success);
}

.history__item.is-buyer.is-latest .history__dot {
  background: var(--success);
  box-shadow: 0 0 0 4px var(--success-soft);
}

.history__title {
  font-weight: 600;
  font-size: 14.5px;
}

.history__item:not(.is-latest) .history__title {
  font-weight: 500;
  color: var(--text-2);
}

.history__who {
  margin-left: 8px;
  padding: 1px 7px;
  border-radius: 999px;
  background: var(--success-soft);
  color: var(--success-text);
  font-size: 11.5px;
  font-weight: 650;
  vertical-align: 1px;
}

.history__details {
  font-size: 13.5px;
  color: var(--text-2);
}

.history__time {
  font-size: 12.5px;
  color: var(--text-3);
}

.history__more {
  justify-self: start;
  margin-left: -10px;
}

.is-flipped {
  transform: rotate(180deg);
}
</style>
