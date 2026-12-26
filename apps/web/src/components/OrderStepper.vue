<script setup lang="ts">
import { computed } from 'vue';
import { buildStages, type StageState } from '../domain/statusModel';
import type { OrderSnapshot } from '../domain/types';

/** Ход заявки — одна линия из шести отрезков. На телефоне подписан только текущий. */
const props = defineProps<{ s: OrderSnapshot }>();

const stages = computed(() => buildStages(props.s));

const isCurrent = (state: StageState) => state === 'current' || state === 'attention';
const SR_STATE: Record<StageState, string> = {
  done: ' — пройден',
  current: ' — текущий этап',
  attention: ' — текущий этап, ждём вас',
  upcoming: ' — впереди',
};
</script>

<template>
  <ol class="stepper" aria-label="Этапы заявки">
    <li
      v-for="(stage, i) in stages"
      :key="stage.id"
      class="stage"
      :class="`is-${stage.state}`"
      :aria-current="isCurrent(stage.state) ? 'step' : undefined"
    >
      <span class="stage__text">
        <span v-if="isCurrent(stage.state)" class="stage__count">Этап {{ i + 1 }} из {{ stages.length }}: </span>
        <span class="stage__label">{{ stage.label }}</span>
        <span class="visually-hidden">{{ SR_STATE[stage.state] }}</span>
        <span v-if="stage.note" class="stage__note">{{ stage.note }}</span>
      </span>
    </li>
  </ol>
</template>

<style scoped>
.stepper {
  position: relative;
  display: grid;
  grid-template-columns: repeat(6, minmax(0, 1fr));
  gap: 2px;
}

.stage {
  padding-top: var(--sp-2);
  padding-right: var(--sp-2);
  border-top: 6px solid var(--line);
  color: var(--ink-3);
  transition: border-color var(--transition);
}

.stage.is-done {
  border-color: var(--done);
  color: var(--ink-2);
}

.stage.is-current {
  border-color: var(--ink);
  color: var(--ink);
}

.stage.is-attention {
  border-color: var(--accent);
  color: var(--ink);
}

.stage__label {
  display: block;
}

.is-current .stage__label,
.is-attention .stage__label {
  font-weight: var(--fw-bold);
}

.stage__note {
  display: block;
  font-size: var(--fs-s);
  color: var(--ink-3);
}

.is-attention .stage__note {
  color: var(--accent);
}

@media (min-width: 720px) {
  .stage__count {
    display: none;
  }
}

@media (min-width: 720px) and (max-width: 1039px) {
  .stage {
    padding-right: 2px; /* больше нельзя: иначе «Комплектация» не помещается в свой отрезок */
  }
}

@media (max-width: 719px) {
  .stepper:has(.is-current, .is-attention) {
    padding-bottom: 28px;
  }

  /* остальные этапы остаются для скринридера и в справке «Как проходит заявка» */
  .stage__text {
    position: absolute;
    left: 0;
    width: 1px;
    height: 1px;
    overflow: hidden;
    clip-path: inset(50%);
    white-space: nowrap;
  }

  .is-current .stage__text,
  .is-attention .stage__text {
    width: 100%;
    height: auto;
    clip-path: none;
  }

  .is-current :is(.stage__label, .stage__note),
  .is-attention :is(.stage__label, .stage__note) {
    display: inline;
  }

  .stage__note::before {
    content: ' · ';
  }
}
</style>
