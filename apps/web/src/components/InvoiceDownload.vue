<script setup lang="ts">
import { FileDown } from '@lucide/vue';
import type { InvoiceView } from '../domain/types';

/** Настоящая ссылка на PDF с атрибутом download — работает без JS и в любом браузере. */
defineProps<{ invoice: InvoiceView; label?: string }>();
</script>

<template>
  <a :href="invoice.href" :download="invoice.downloadName" data-testid="invoice-download">
    <FileDown :size="18" aria-hidden="true" />
    {{ label ?? 'Скачать счёт PDF' }}
  </a>
</template>
