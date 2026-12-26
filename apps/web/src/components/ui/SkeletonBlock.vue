<script setup lang="ts">
/** Место под содержимое, пока оно грузится. */
defineProps<{ height: number; width?: number }>();
</script>

<template>
  <div class="skeleton" :style="{ height: `${height}px`, width: width ? `min(${width}px, 100%)` : undefined }" />
</template>

<style scoped>
.skeleton {
  background: var(--sunk);
}
</style>
