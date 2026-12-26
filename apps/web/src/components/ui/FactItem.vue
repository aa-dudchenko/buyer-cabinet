<script setup lang="ts">
/** Пара «подпись — значение» внутри FactList. `wide` занимает всю строку. */
defineProps<{ label: string; wide?: boolean }>();
</script>

<template>
  <div class="fact" :class="{ 'is-wide': wide }">
    <dt>{{ label }}</dt>
    <dd><slot /></dd>
  </div>
</template>

<style scoped>
.fact {
  max-width: 100%;
}

.is-wide {
  flex-basis: 100%;
}

dt {
  font-size: var(--fs-s);
  color: var(--ink-3);
}

dd {
  display: flex;
  align-items: center;
  gap: var(--sp-1);
  overflow-wrap: anywhere;
}

/* крупный текст на узком экране: кнопка копирования уходит под значение */
@container (width < 20rem) {
  dd {
    flex-wrap: wrap;
  }
}
</style>
