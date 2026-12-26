<script setup lang="ts">
/** Кнопка-иконка. Подпись обязательна: без неё действие понятно не всем. */
defineProps<{ label: string }>();
</script>

<template>
  <button type="button" class="icon-btn" :aria-label="label" :title="label"><slot /></button>
</template>

<style scoped>
.icon-btn {
  display: inline-grid;
  place-items: center;
  flex: none;
  width: var(--control-s);
  height: var(--control-s);
  padding: 0;
  font-size: var(--fs-m); /* иконка не растёт вместе с заголовком, рядом с которым стоит */
  border: 0;
  border-radius: var(--radius);
  background: transparent;
  color: var(--ink-3);
  cursor: pointer;
  transition:
    background-color var(--transition),
    color var(--transition);
}

.icon-btn:hover {
  background: var(--sunk);
  color: var(--ink);
}
</style>
