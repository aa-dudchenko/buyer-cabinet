<script setup lang="ts">
import type { Tone } from '../../domain/types';

withDefaults(defineProps<{ tone: Tone; dot?: boolean }>(), { dot: true });
</script>

<template>
  <!-- стили .badge и .tone-* — общие токены статусов, лежат в styles/base.css -->
  <span class="badge" :class="`tone-${tone}`">
    <span v-if="dot" class="badge-dot" aria-hidden="true" />
    <slot />
  </span>
</template>
