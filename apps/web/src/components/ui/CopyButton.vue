<script setup lang="ts">
import { Check, Copy } from '@lucide/vue';
import { onBeforeUnmount, ref } from 'vue';

/** Копирование ИНН, КПП, номера заявки — того, что покупатель вставляет в платёжку или письмо. */
const props = defineProps<{ value: string; label: string }>();

const copied = ref(false);
let timer: number | undefined;

async function copy() {
  try {
    await navigator.clipboard.writeText(props.value);
    copied.value = true;
    window.clearTimeout(timer);
    timer = window.setTimeout(() => (copied.value = false), 1600);
  } catch {
    /* буфер обмена недоступен (http, старый браузер) — значение остаётся видимым для ручного копирования */
  }
}

onBeforeUnmount(() => window.clearTimeout(timer));
</script>

<template>
  <button
    type="button"
    class="copy-btn"
    :class="{ 'is-copied': copied }"
    :aria-label="copied ? `${label}: скопировано` : `Скопировать ${label}`"
    :title="copied ? 'Скопировано' : 'Скопировать'"
    @click="copy"
  >
    <Check v-if="copied" :size="15" aria-hidden="true" />
    <Copy v-else :size="15" aria-hidden="true" />
  </button>
</template>

<style scoped>
.copy-btn {
  display: inline-grid;
  place-items: center;
  width: var(--control-s);
  height: var(--control-s);
  margin-block: calc((1lh - var(--control-s)) / 2); /* зона нажатия не раздвигает строку */
  flex: none;
  border: 0;
  border-radius: var(--radius);
  background: transparent;
  color: var(--ink-3);
  cursor: pointer;
  transition:
    background-color var(--transition),
    color var(--transition);
}

.copy-btn:hover {
  background: var(--sunk);
  color: var(--ink);
}

.copy-btn.is-copied {
  color: var(--done);
}
</style>
