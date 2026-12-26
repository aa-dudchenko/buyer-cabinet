<script setup lang="ts">
import { ChevronLeft, ChevronRight, FlaskConical } from '@lucide/vue';
import { computed, nextTick, useTemplateRef, watch } from 'vue';
import { SCENARIOS, type ScenarioId } from '../domain/scenarios';

/**
 * Панель демонстрации — не часть кабинета покупателя. Нужна проверяющему,
 * чтобы пролистать жизненный цикл заявки. Визуально отделена тёмным фоном.
 */
const props = defineProps<{ current: ScenarioId }>();
const emit = defineEmits<{ change: [id: ScenarioId] }>();

const index = computed(() => SCENARIOS.findIndex((s) => s.id === props.current));
const active = computed(() => SCENARIOS[index.value]!);
const list = useTemplateRef<HTMLOListElement>('list');

function go(delta: number) {
  const next = SCENARIOS[index.value + delta];
  if (next) emit('change', next.id);
}

// активный шаг держим в зоне видимости — на телефоне список прокручивается по горизонтали
watch(
  () => props.current,
  async () => {
    await nextTick();
    list.value
      ?.querySelector<HTMLElement>('[aria-current="step"]')
      ?.scrollIntoView({ block: 'nearest', inline: 'center', behavior: 'smooth' });
  },
  { immediate: true },
);
</script>

<template>
  <section class="demo-bar" aria-label="Демо-режим: состояние заявки">
    <div class="demo-bar__inner">
      <div class="demo-bar__head">
        <span class="demo-bar__tag"><FlaskConical :size="14" aria-hidden="true" /> Демо</span>
        <span class="demo-bar__title">Состояние заявки для просмотра прототипа</span>
        <span class="demo-bar__hint">{{ active.hint }}</span>
      </div>
      <div class="demo-bar__controls">
        <button type="button" class="demo-bar__arrow" :disabled="index === 0" aria-label="Предыдущее состояние" @click="go(-1)">
          <ChevronLeft :size="18" aria-hidden="true" />
        </button>
        <ol ref="list" class="demo-bar__steps">
          <li v-for="(s, i) in SCENARIOS" :key="s.id">
            <button
              type="button"
              class="demo-bar__step"
              :aria-current="s.id === current ? 'step' : undefined"
              :title="s.hint"
              @click="emit('change', s.id)"
            >
              <span class="demo-bar__num">{{ i + 1 }}</span>
              {{ s.label }}
              <span v-if="'isSource' in s && s.isSource" class="demo-bar__source">из данных</span>
            </button>
          </li>
        </ol>
        <button
          type="button"
          class="demo-bar__arrow"
          :disabled="index === SCENARIOS.length - 1"
          aria-label="Следующее состояние"
          @click="go(1)"
        >
          <ChevronRight :size="18" aria-hidden="true" />
        </button>
      </div>
    </div>
  </section>
</template>

<style scoped>
.demo-bar {
  background: #161b26;
  color: #e6e9ef;
  border-bottom: 1px solid #0b0e14;
}

.demo-bar__inner {
  max-width: var(--page-max);
  margin: 0 auto;
  padding: 10px var(--gutter) 12px;
  display: grid;
  gap: 8px;
}

.demo-bar__head {
  display: flex;
  align-items: center;
  gap: 10px;
  flex-wrap: wrap;
  font-size: 13px;
}

.demo-bar__tag {
  display: inline-flex;
  align-items: center;
  gap: 5px;
  padding: 2px 8px;
  border-radius: 6px;
  background: #f2c14e;
  color: #1a1407;
  font-weight: 700;
  font-size: 12px;
  text-transform: uppercase;
  letter-spacing: 0.05em;
}

.demo-bar__title {
  font-weight: 600;
}

.demo-bar__hint {
  color: #9aa3b5;
}

.demo-bar__hint::before {
  content: '· ';
}

.demo-bar__controls {
  display: flex;
  align-items: center;
  gap: 6px;
  min-width: 0;
}

.demo-bar__steps {
  display: flex;
  gap: 6px;
  margin: 0;
  padding: 2px;
  list-style: none;
  overflow-x: auto;
  scrollbar-width: none;
  flex: 1;
  min-width: 0;
}

.demo-bar__steps::-webkit-scrollbar {
  display: none;
}

.demo-bar__step {
  display: inline-flex;
  align-items: center;
  gap: 7px;
  padding: 6px 12px 6px 6px;
  border-radius: 999px;
  border: 1px solid #2c3444;
  background: #1f2633;
  color: #c9d0dc;
  font-size: 13px;
  font-weight: 500;
  white-space: nowrap;
  cursor: pointer;
}

.demo-bar__step:hover {
  border-color: #46526a;
  color: #fff;
}

.demo-bar__step[aria-current='step'] {
  background: #fff;
  border-color: #fff;
  color: #111827;
  font-weight: 650;
}

.demo-bar__num {
  display: inline-grid;
  place-items: center;
  width: 20px;
  height: 20px;
  border-radius: 50%;
  background: #2c3444;
  color: #c9d0dc;
  font-size: 11px;
  font-weight: 700;
}

.demo-bar__step[aria-current='step'] .demo-bar__num {
  background: var(--primary);
  color: #fff;
}

.demo-bar__source {
  padding: 1px 6px;
  border-radius: 999px;
  background: rgba(242, 193, 78, 0.18);
  color: #f2c14e;
  font-size: 11px;
  font-weight: 600;
}

.demo-bar__step[aria-current='step'] .demo-bar__source {
  background: #fdf1d3;
  color: #7a5200;
}

.demo-bar__arrow {
  display: grid;
  place-items: center;
  width: 32px;
  height: 32px;
  flex: none;
  border-radius: 50%;
  border: 1px solid #2c3444;
  background: #1f2633;
  color: #e6e9ef;
  cursor: pointer;
}

.demo-bar__arrow:disabled {
  opacity: 0.35;
  cursor: default;
}

@media (max-width: 760px) {
  .demo-bar__title {
    display: none;
  }

  .demo-bar__hint::before {
    content: '';
  }
}
</style>
