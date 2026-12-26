<script setup lang="ts">
import { Moon, Sun } from '@lucide/vue';
import { useTheme } from '../composables/useTheme';
import IconButton from './ui/IconButton.vue';

const { theme, toggle } = useTheme();
</script>

<template>
  <IconButton :label="theme === 'dark' ? 'Включить светлую тему' : 'Включить тёмную тему'" data-testid="theme-toggle" @click="toggle">
    <Sun v-if="theme === 'dark'" :size="18" aria-hidden="true" />
    <Moon v-else :size="18" aria-hidden="true" />
  </IconButton>
</template>
