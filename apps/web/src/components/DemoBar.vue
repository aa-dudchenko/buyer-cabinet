<script setup lang="ts">
import { DEMO_ACTIONS, SCENARIOS, type DemoActionId, type ScenarioId } from '@bc/shared';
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
  <section class="demo" aria-label="Демо-режим: состояние заявки">
    <div class="demo__inner">
      <div class="demo__row">
        <b class="demo__tag">Демо</b>
        <ol ref="list" class="demo__steps" aria-label="Перейти к состоянию">
          <li v-for="(s, i) in SCENARIOS" :key="s.id">
            <button
              type="button"
              class="demo__step"
              :aria-current="s.id === current ? 'step' : undefined"
              :title="s.hint"
              :disabled="pending"
              @click="emit('change', s.id)"
            >
              <span class="demo__num">{{ i + 1 }}</span> {{ s.label }}
            </button>
          </li>
        </ol>
      </div>

      <div class="demo__row">
        <div v-if="managerActions.length" class="demo__manager" role="group" aria-label="Действия за менеджера">
          <span class="demo__muted">За менеджера:</span>
          <button v-for="a in managerActions" :key="a.id" type="button" class="demo__action" :disabled="pending" @click="emit('act', a.id)">
            {{ a.label }}
          </button>
        </div>
        <div class="demo__mode">
          <span class="demo__muted" :class="`is-${mode}`" data-testid="demo-mode">{{
            mode === 'live' ? 'Данные на сервере' : 'Работает в браузере, без сервера'
          }}</span>
          <button v-if="canReconnect" type="button" class="demo__action" :disabled="pending" @click="emit('reconnect')">Подключиться</button>
        </div>
      </div>
    </div>
  </section>
</template>

<style scoped>
.demo {
  background: var(--demo-bg);
  color: var(--demo-text);
  font-size: var(--fs-s);
}

.demo :focus-visible {
  outline-color: var(--demo-text);
  outline-offset: -2px;
}

.demo__inner {
  max-width: var(--page-max);
  margin: 0 auto;
  padding: var(--sp-1) var(--gutter);
}

.demo__row {
  display: flex;
  min-height: var(--control-s);
  align-items: center;
  gap: var(--sp-3);
}

.demo__tag {
  flex: none;
  white-space: nowrap;
  font-weight: var(--fw-bold);
}

.demo__steps,
.demo__manager {
  position: relative;
  display: flex;
  align-items: center;
  min-width: 0;
  overflow-x: auto;
  white-space: nowrap;
  scrollbar-width: none;
}

.demo__steps > *,
.demo__manager > * {
  flex: none;
}

.demo__manager {
  gap: var(--sp-3);
}

.demo__step,
.demo__action {
  min-height: var(--control-s);
  border: 0;
  background: none;
  cursor: pointer;
  transition:
    background-color var(--transition),
    color var(--transition),
    text-decoration-color var(--transition);
}

.demo__step {
  padding: 0 var(--sp-3);
  border-radius: var(--radius);
}

.demo__step:hover:not(:disabled) {
  background: var(--demo-hover);
}

.demo__action:hover:not(:disabled) {
  text-decoration-color: currentColor;
}

.demo__step[aria-current='step'],
.demo__step[aria-current='step']:hover {
  background: var(--demo-text);
  color: var(--demo-bg);
  font-weight: var(--fw-medium);
}

.demo__num {
  opacity: 0.75;
}

.demo__action {
  padding: 0 var(--sp-1);
  text-decoration: underline;
  text-decoration-color: var(--demo-line);
  text-underline-offset: 3px;
}

.demo__step:disabled,
.demo__action:disabled {
  cursor: progress;
}

.demo__muted {
  color: var(--demo-text-2);
}

.demo__mode {
  display: flex;
  align-items: center;
  gap: var(--sp-2);
  flex: none;
  margin-left: auto;
}

.demo__mode .demo__muted::before {
  content: '';
  display: inline-block;
  width: 7px;
  height: 7px;
  margin-right: 6px;
  background: var(--demo-local);
}

.demo__mode .is-live::before {
  background: var(--demo-live);
}

@container (width < 45rem) {
  /* всё в норме — на телефоне об этом не сообщаем; о локальном режиме сообщаем всегда */
  .demo__mode:has(.is-live) {
    display: none;
  }

  .demo__row:has(.is-local) {
    flex-wrap: wrap;
    row-gap: 0;
  }

  .demo__mode {
    flex: 0 1 auto;
    flex-wrap: wrap;
    column-gap: var(--sp-2);
    min-width: 0;
    margin-left: 0;
  }
}
</style>
