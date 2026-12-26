<script setup lang="ts" generic="Id extends string">
/** Вкладки-фильтр: меняют состав одного списка, поэтому это группа кнопок с aria-pressed, а не role="tab" с панелями. */
defineProps<{ tabs: readonly { id: Id; label: string; count: number }[]; label: string }>();
const active = defineModel<Id>({ required: true });
</script>

<template>
  <div class="tabs" role="group" :aria-label="label">
    <button v-for="t in tabs" :key="t.id" type="button" class="tabs__btn" :aria-pressed="active === t.id" @click="active = t.id">
      {{ t.label }} <span class="tabs__count num">{{ t.count }}</span>
    </button>
  </div>
</template>

<style scoped>
.tabs {
  display: flex;
  flex-wrap: wrap;
  column-gap: var(--sp-4);
}

.tabs__btn {
  min-height: var(--control-s);
  padding: 0;
  border: 0;
  background: linear-gradient(var(--ink), var(--ink)) left bottom / 0 2px no-repeat;
  color: var(--ink-2);
  cursor: pointer;
  transition:
    background-size var(--transition),
    color var(--transition);
}

/* подчёркивание выезжает слева */
.tabs__btn:hover {
  color: var(--ink);
  background-size: 40% 2px;
}

.tabs__btn[aria-pressed='true'] {
  background-size: 100% 2px;
  color: var(--ink);
  font-weight: var(--fw-medium);
}

.tabs__count {
  color: var(--ink-3);
}
</style>
