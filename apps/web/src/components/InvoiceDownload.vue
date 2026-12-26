<script setup lang="ts">
import { FileDown } from '@lucide/vue';
import { ref } from 'vue';
import { loadInvoiceFile, saveFile } from '../api/invoiceFile';
import { useNotify } from '../composables/useToast';
import type { InvoiceView } from '../domain/types';
import BaseButton from './ui/BaseButton.vue';

/**
 * Настоящая ссылка на PDF: её можно открыть в новой вкладке и скопировать. Обычный клик скачивает файл сам:
 * при сбое браузер лишь пометил бы загрузку неудачной, а страница промолчала бы.
 */
const props = defineProps<{ invoice: InvoiceView; variant: 'primary' | 'secondary'; label?: string }>();
const notify = useNotify();
const loading = ref(false);

async function download(event: MouseEvent) {
  if (event.ctrlKey || event.metaKey || event.shiftKey || event.altKey) return;
  event.preventDefault();
  if (loading.value) return;
  loading.value = true;
  const { href, downloadName } = props.invoice;
  try {
    saveFile(await loadInvoiceFile(href), downloadName);
  } catch (e) {
    notify(`Счёт не скачался. ${(e as Error).message}`, 'error');
  } finally {
    loading.value = false;
  }
}
</script>

<template>
  <BaseButton :variant="variant" :href="invoice.href" :download="invoice.downloadName" data-testid="invoice-download" :aria-busy="loading" @click="download">
    <FileDown :size="18" aria-hidden="true" />
    {{ label ?? 'Скачать счёт PDF' }}
  </BaseButton>
</template>
