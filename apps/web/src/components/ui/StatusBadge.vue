<script setup lang="ts">
import type { Tone } from '../../domain/types';

/** Статус словами; цветная метка только дублирует смысл. */
defineProps<{ tone: Tone }>();
</script>

<template>
  <span class="status" :class="`is-${tone}`"><slot /></span>
</template>

<style scoped>
.status {
  display: inline-flex;
  align-items: baseline;
  gap: var(--sp-2);
  font-weight: var(--fw-bold);
}

.status::before {
  content: '';
  width: 0.5625rem;
  height: 0.5625rem;
  flex: none;
  border: 2px solid var(--mark, var(--ink));
  background: var(--mark, var(--ink));
}

.is-neutral {
  --mark: var(--line-strong);
}

.is-neutral::before {
  background: none;
}

.is-warning {
  --mark: var(--accent);
  color: var(--accent);
}

.is-success {
  --mark: var(--done);
}

.is-danger {
  --mark: var(--error);
}
</style>
