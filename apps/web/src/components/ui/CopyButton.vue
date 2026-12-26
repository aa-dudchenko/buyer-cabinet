<script setup lang="ts">
import { Check, Copy } from '@lucide/vue';
import { onBeforeUnmount, ref } from 'vue';
import IconButton from './IconButton.vue';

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
  <IconButton class="copy-btn" :class="{ 'is-copied': copied }" :label="copied ? `${label}: скопировано` : `Скопировать ${label}`" @click="copy">
    <Check v-if="copied" :size="15" aria-hidden="true" />
    <Copy v-else :size="15" aria-hidden="true" />
  </IconButton>
</template>

<style scoped>
.copy-btn {
  margin-block: calc((1lh - var(--control-s)) / 2); /* зона нажатия не раздвигает строку */
}

.copy-btn.is-copied {
  color: var(--done);
}
</style>
