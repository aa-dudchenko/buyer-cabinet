<script setup lang="ts">
import { FileDown } from '@lucide/vue';
import type { InvoiceView } from '../domain/types';
import BaseButton from './ui/BaseButton.vue';

/** Настоящая ссылка на PDF с атрибутом download — работает без JS и в любом браузере. */
defineProps<{ invoice: InvoiceView; variant: 'primary' | 'secondary'; label?: string }>();
</script>

<template>
  <BaseButton :variant="variant" :href="invoice.href" :download="invoice.downloadName" data-testid="invoice-download">
    <FileDown :size="18" aria-hidden="true" />
    {{ label ?? 'Скачать счёт PDF' }}
  </BaseButton>
</template>
