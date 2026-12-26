<script setup lang="ts">
import { computed } from 'vue';
import { buildStages, type StageState } from '../domain/statusModel';
import type { OrderSnapshot } from '../domain/types';

/** Ход заявки — одна линия из шести отрезков. На телефоне подписан только текущий. */
const props = defineProps<{ s: OrderSnapshot }>();

const stages = computed(() => buildStages(props.s));
const currentIndex = computed(() => stages.value.findIndex((stage) => isCurrent(stage.state)));
const current = computed(() => stages.value[currentIndex.value]);

const isCurrent = (state: StageState) => state === 'current' || state === 'attention';
const SR_STATE: Record<StageState, string> = {
  done: 'пройден',
  current: 'текущий этап',
  attention: 'текущий этап',
  upcoming: 'впереди',
};
</script>

<template>
  <div>
    <ol class="stepper" aria-label="Этапы заявки">
      <li
        v-for="stage in stages"
        :key="stage.id"
        class="stage"
        :class="`is-${stage.state}`"
        :aria-current="isCurrent(stage.state) ? 'step' : undefined"
      >
        <span class="stage__text">
          <span class="stage__label">{{ stage.label }}</span>
          <span class="visually-hidden">{{ ` — ${SR_STATE[stage.state]}${stage.note ? ', ' : ''}` }}</span>
          <span v-if="stage.note" class="stage__note">{{ stage.note }}</span>
        </span>
      </li>
    </ol>
    <!-- на узком экране подписан только текущий этап; скринридер уже прочитал его в списке -->
    <p v-if="current" class="caption" :class="`is-${current.state}`" aria-hidden="true">
      Этап {{ currentIndex + 1 }} из {{ stages.length }}: <b>{{ current.label }}</b><span v-if="current.note" class="caption__note"> · {{ current.note }}</span>
    </p>
  </div>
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

.caption {
  min-height: 28px;
}

.caption b {
  font-weight: var(--fw-bold);
}

.caption__note {
  font-size: var(--fs-s);
  color: var(--ink-3);
}

.is-attention .caption__note {
  color: var(--accent);
}

@container (width >= 45rem) {
  .caption {
    display: none;
  }
}

@container (width >= 45rem) and (width < 65rem) {
  .stage {
    padding-right: 2px; /* больше нельзя: иначе «Комплектация» не помещается в свой отрезок */
  }
}

@container (width < 45rem) {
  /* названия остальных этапов остаются для скринридера и в справке «Как проходит заявка» */
  .stage__text {
    position: absolute;
    width: 1px;
    height: 1px;
    overflow: hidden;
    clip-path: inset(50%);
    white-space: nowrap;
  }
}
</style>
