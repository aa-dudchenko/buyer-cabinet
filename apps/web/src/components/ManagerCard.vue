<script setup lang="ts">
import { SUPPLIER } from '@bc/shared';
import { computed } from 'vue';
import BaseButton from './ui/BaseButton.vue';
import InfoSection from './ui/InfoSection.vue';

const props = defineProps<{ orderNumber: string }>();
const { manager } = SUPPLIER;
const mailto = computed(() => `mailto:${manager.email}?subject=${encodeURIComponent(`Заявка № ${props.orderNumber}`)}`);
</script>

<template>
  <InfoSection title="Вопросы по заявке">
    <p>{{ manager.title }}<br /><span class="manager__hours">{{ manager.hours }}</span></p>
    <p class="manager__contacts">
      <BaseButton variant="quiet" :href="mailto">Написать письмо</BaseButton>
      <BaseButton variant="quiet" class="num" :href="`tel:${manager.phone.replace(/[^+\d]/g, '')}`">{{ manager.phone }}</BaseButton>
    </p>
    <p class="small">Назовите номер заявки {{ orderNumber }} — так ответим быстрее.</p>
  </InfoSection>
</template>

<style scoped>
.manager__hours {
  color: var(--ink-3);
}

.manager__contacts {
  display: grid;
  justify-items: start;
}
</style>
