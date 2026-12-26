<script setup lang="ts">
import { useId } from 'vue';

/** Раздел с заголовком и ровным шагом между блоками. */
defineProps<{ title: string }>();
const id = useId();
</script>

<template>
  <section class="info" :aria-labelledby="id">
    <h2 :id="id" class="section-title">{{ title }}</h2>
    <slot />
  </section>
</template>

<style scoped>
.info {
  display: grid;
  gap: var(--sp-3);
  align-content: start;
}
</style>
