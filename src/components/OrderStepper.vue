<script setup lang="ts">
import { Check } from '@lucide/vue';
import { computed } from 'vue';
import { STAGES, buildStages, type StageState } from '../domain/statusModel';
import type { OrderSnapshot } from '../domain/types';

const props = defineProps<{ s: OrderSnapshot }>();
const stages = computed(() => buildStages(props.s));

const isCurrent = (state: StageState) => state === 'current' || state === 'attention';
const srState = (state: StageState) => (state === 'done' ? ' — пройден' : state === 'upcoming' ? ' — впереди' : ' — текущий этап');
</script>

<template>
  <div class="stepper-wrap">
    <h3 class="visually-hidden">Этапы обработки заявки</h3>
    <ol class="stepper">
      <li
        v-for="(stage, i) in stages"
        :key="stage.id"
        class="stepper__item"
        :class="`is-${stage.state}`"
        :aria-current="isCurrent(stage.state) ? 'step' : undefined"
      >
        <span class="stepper__marker" aria-hidden="true">
          <Check v-if="stage.state === 'done'" :size="14" :stroke-width="3" />
          <template v-else-if="stage.state === 'attention'">!</template>
          <template v-else>{{ i + 1 }}</template>
        </span>
        <span class="stepper__text">
          <span class="stepper__label">{{ stage.label }}</span>
          <span v-if="stage.note" class="stepper__note">{{ stage.note }}</span>
          <span class="visually-hidden">{{ srState(stage.state) }}</span>
        </span>
      </li>
    </ol>

    <details class="stepper__help">
      <summary>Как проходит заявка</summary>
      <ol>
        <li v-for="stage in STAGES" :key="stage.id">
          <b>{{ stage.label }}.</b> {{ stage.description }}
        </li>
      </ol>
      <p>
        Оплата идёт отдельно от обработки: счёт можно скачать сразу после выставления, а комплектация начинается, когда деньги
        поступили. Если какая-то позиция ещё в подборе, на неё выставляется отдельный счёт — оплаченный счёт не меняется.
      </p>
    </details>
  </div>
</template>

<style scoped>
.stepper-wrap {
  margin-top: auto;
  padding: 22px 24px 16px;
  border-top: 1px solid var(--border);
  background: linear-gradient(var(--surface-2), var(--surface));
}

.stepper {
  display: grid;
  grid-template-columns: repeat(6, minmax(0, 1fr));
  margin: 0;
  padding: 0;
  list-style: none;
}

.stepper__item {
  position: relative;
  display: flex;
  flex-direction: column;
  align-items: center;
  text-align: center;
  gap: 8px;
  padding: 0 4px;
  --line: var(--border-strong);
}

/* соединительная линия к предыдущему этапу */
.stepper__item + .stepper__item::before {
  content: '';
  position: absolute;
  top: 13px;
  right: calc(50% + 18px);
  left: calc(-50% + 18px);
  height: 2px;
  border-radius: 2px;
  background: var(--line);
}

.stepper__item.is-done + .stepper__item::before,
.stepper__item.is-done + .stepper__item.is-done::before {
  --line: var(--success);
}

.stepper__marker {
  display: grid;
  place-items: center;
  width: 28px;
  height: 28px;
  border-radius: 50%;
  font-size: 13px;
  font-weight: 700;
  background: var(--surface);
  border: 2px solid var(--border-strong);
  color: var(--text-3);
  position: relative;
  z-index: 1;
}

.is-done .stepper__marker {
  background: var(--success);
  border-color: var(--success);
  color: #fff;
}

.is-current .stepper__marker {
  background: var(--primary);
  border-color: var(--primary);
  color: #fff;
  box-shadow: 0 0 0 5px var(--primary-soft);
}

.is-attention .stepper__marker {
  background: var(--warning);
  border-color: var(--warning);
  color: #fff;
  box-shadow: 0 0 0 5px #fdecc8;
}

.stepper__text {
  display: grid;
  gap: 2px;
}

.stepper__label {
  font-size: 13px;
  font-weight: 600;
  color: var(--text-2);
  line-height: 1.3;
}

.is-current .stepper__label,
.is-attention .stepper__label {
  color: var(--text);
  font-weight: 700;
}

.is-upcoming .stepper__label {
  color: var(--text-3);
  font-weight: 500;
}

.stepper__note {
  font-size: 12px;
  color: var(--text-3);
}

.is-attention .stepper__note {
  color: var(--warning-text);
  font-weight: 600;
}


.stepper__help {
  margin-top: 16px;
  font-size: 14px;
  color: var(--text-2);
}

.stepper__help summary {
  cursor: pointer;
  color: var(--primary);
  font-weight: 600;
  width: fit-content;
  border-radius: 6px;
}

.stepper__help ol {
  margin: 10px 0 8px;
  padding-left: 20px;
  display: grid;
  gap: 4px;
}

.stepper__help b {
  color: var(--text);
}

/* Вертикальный степпер на узких экранах */
@media (max-width: 760px) {
  .stepper-wrap {
    padding: 18px 18px 14px;
  }

  .stepper {
    grid-template-columns: 1fr;
    gap: 14px;
  }

  .stepper__item {
    flex-direction: row;
    align-items: flex-start;
    text-align: left;
    gap: 12px;
    padding: 0;
  }

  .stepper__item + .stepper__item::before {
    top: -14px;
    bottom: auto;
    left: 13px;
    right: auto;
    width: 2px;
    height: 14px;
  }

  .stepper__text {
    padding-top: 3px;
    display: flex;
    flex-wrap: wrap;
    gap: 2px 8px;
    align-items: baseline;
  }
}
</style>
