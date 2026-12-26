<script setup lang="ts">
import { computed } from 'vue';
import BaseButton from './ui/BaseButton.vue';
import InfoSection from './ui/InfoSection.vue';

const props = defineProps<{ orderNumber: string }>();
const mailto = computed(() => `mailto:sales@example.com?subject=${encodeURIComponent(`Заявка № ${props.orderNumber}`)}`);
</script>

<template>
  <InfoSection title="Вопросы по заявке">
    <p>Менеджер отдела продаж<br /><span class="manager__hours">Пн–Пт, 9:00–18:00 по Москве</span></p>
    <p class="manager__contacts">
      <BaseButton variant="quiet" :href="mailto">Написать письмо</BaseButton>
      <BaseButton variant="quiet" class="num" href="tel:+70000000000">+7 000 000-00-00</BaseButton>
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
