<script setup lang="ts">
import { DEMO_ACTIONS, SCENARIOS, type DemoActionId, type ScenarioId } from '@bc/shared';
import { FlaskConical, RotateCcw } from '@lucide/vue';
import { computed, nextTick, useTemplateRef, watch } from 'vue';

/**
 * Панель демонстрации — не часть кабинета покупателя. Показывает заявку в любом состоянии
 * и даёт сделать следующий шаг «за менеджера». Визуально отделена тёмным фоном.
 */
const props = defineProps<{
  current: ScenarioId | null;
  actions: DemoActionId[];
  pending: boolean;
  mode: 'live' | 'local';
  canReconnect: boolean;
}>();
const emit = defineEmits<{ change: [id: ScenarioId]; act: [id: DemoActionId]; reconnect: [] }>();

const hint = computed(() => SCENARIOS.find((s) => s.id === props.current)?.hint);
const managerActions = computed(() => DEMO_ACTIONS.filter((a) => props.actions.includes(a.id)));
const list = useTemplateRef<HTMLOListElement>('list');

// активный шаг держим в зоне видимости — на телефоне список прокручивается по горизонтали
watch(
  () => props.current,
  async () => {
    await nextTick();
    const step = list.value?.querySelector<HTMLElement>('[aria-current="step"]');
    // двигаем только сам список: scrollIntoView сдвинул бы и страницу
    if (step && list.value) list.value.scrollTo({ left: step.offsetLeft - (list.value.clientWidth - step.offsetWidth) / 2, behavior: 'smooth' });
  },
  { immediate: true },
);
</script>

<template>
  <section class="demo-bar" aria-label="Демо-режим: состояние заявки">
    <div class="demo-bar__inner">
      <div class="demo-bar__head">
        <span class="demo-bar__tag"><FlaskConical :size="14" aria-hidden="true" /> Демо</span>
        <span v-if="hint" class="demo-bar__hint">{{ hint }}</span>
        <span class="demo-bar__mode" :class="`is-${mode}`" data-testid="demo-mode">
          {{ mode === 'live' ? 'Данные на сервере' : 'Работает в браузере, без сервера' }}
        </span>
        <button v-if="canReconnect" type="button" class="demo-bar__action" :disabled="pending" @click="emit('reconnect')">
          <RotateCcw :size="13" aria-hidden="true" /> Подключиться
        </button>
      </div>

      <ol ref="list" class="demo-bar__steps" aria-label="Перейти к состоянию">
        <li v-for="(s, i) in SCENARIOS" :key="s.id">
          <button
            type="button"
            class="demo-bar__step"
            :aria-current="s.id === current ? 'step' : undefined"
            :title="s.hint"
            :disabled="pending"
            @click="emit('change', s.id)"
          >
            <span class="demo-bar__num">{{ i + 1 }}</span>
            {{ s.label }}
          </button>
        </li>
      </ol>

      <div v-if="managerActions.length" class="demo-bar__manager" role="group" aria-label="Действия за менеджера">
        <span class="demo-bar__label">За менеджера:</span>
        <button
          v-for="a in managerActions"
          :key="a.id"
          type="button"
          class="demo-bar__action"
          :disabled="pending"
          @click="emit('act', a.id)"
        >
          {{ a.label }}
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

.demo-bar__hint {
  color: #9aa3b5;
}

.demo-bar__steps {
  display: flex;
  gap: 6px;
  margin: 0;
  padding: 2px;
  list-style: none;
  position: relative;
  overflow-x: auto;
  scrollbar-width: none;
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

.demo-bar__mode {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  margin-left: auto;
  color: #9aa3b5;
}

.demo-bar__mode::before {
  content: '';
  width: 8px;
  height: 8px;
  border-radius: 50%;
  background: #f2c14e;
}

.demo-bar__mode.is-live::before {
  background: #32d583;
}

.demo-bar__manager {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 6px;
  font-size: 13px;
}

.demo-bar__label {
  color: #9aa3b5;
}

.demo-bar__action {
  display: inline-flex;
  align-items: center;
  gap: 5px;
  padding: 4px 10px;
  border-radius: 8px;
  border: 1px solid #46526a;
  background: transparent;
  color: #e6e9ef;
  font-size: 13px;
  font-weight: 550;
  cursor: pointer;
}

.demo-bar__action:hover:not(:disabled) {
  background: #2c3444;
}

.demo-bar__step:disabled,
.demo-bar__action:disabled {
  opacity: 0.6;
  cursor: progress;
}

@media (max-width: 760px) {
  .demo-bar__hint {
    display: none;
  }

  .demo-bar__manager {
    flex-wrap: nowrap;
    overflow-x: auto;
    white-space: nowrap;
    scrollbar-width: none;
  }

  .demo-bar__manager > * {
    flex: none;
  }

  .demo-bar__mode {
    margin-left: 0;
  }

  .demo-bar__action {
    min-height: 32px;
  }
}
</style>
