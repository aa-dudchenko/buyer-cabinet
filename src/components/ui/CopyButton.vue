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
  width: 30px;
  height: 30px;
  border-radius: 8px;
  border: 0;
  background: transparent;
  color: var(--text-3);
  cursor: pointer;
  flex: none;
}

.copy-btn:hover {
  background: var(--neutral-soft);
  color: var(--text);
}

.copy-btn.is-copied {
  color: var(--success);
}
</style>
