<script setup lang="ts">
/** Раскрывающийся блок на нативном <details>: клавиатура и поиск по странице работают сами. */
defineProps<{ title: string }>();
</script>

<template>
  <details class="disclosure">
    <summary>{{ title }}</summary>
    <slot />
  </details>
</template>

<style scoped>
/* плавное раскрытие; где не поддерживается, блок просто открывается */
.disclosure {
  interpolate-size: allow-keywords;
}

.disclosure::details-content {
  height: 0;
  overflow: clip;
  transition:
    height var(--transition),
    content-visibility var(--transition) allow-discrete;
}

.disclosure[open]::details-content {
  height: auto;
}

summary {
  width: fit-content;
  padding: var(--sp-2) 0;
  color: var(--ink-2);
  cursor: pointer;
  transition: color var(--transition);
}

summary:hover {
  color: var(--ink);
}

@container (width < 45rem) {
  summary {
    padding: var(--sp-3) 0; /* зона нажатия пальцем */
  }
}
</style>
