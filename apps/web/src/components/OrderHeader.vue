<script setup lang="ts">
import { computed } from 'vue';
import { formatDay, positions } from '@bc/shared';
import { PROCESSING_BADGE, paymentBadge } from '../domain/statusModel';
import type { OrderSnapshot } from '../domain/types';
import CopyButton from './ui/CopyButton.vue';
import FactItem from './ui/FactItem.vue';
import FactList from './ui/FactList.vue';
import StatusBadge from './ui/StatusBadge.vue';

const props = defineProps<{ s: OrderSnapshot }>();

const processing = computed(() => PROCESSING_BADGE[props.s.processing]);
const payment = computed(() => paymentBadge(props.s));
</script>

<template>
  <div class="order-header">
    <div>
      <!-- кнопка рядом с заголовком, а не внутри: иначе скринридер читает её как часть названия -->
      <div class="order-header__title">
        <h1>Заявка № {{ s.number }}</h1>
        <CopyButton :value="s.number" label="номер заявки" />
      </div>
      <p class="order-header__meta">
        от <time :datetime="s.createdAt">{{ formatDay(s.createdAt) }}</time>, {{ positions(s.items.length) }}. Плательщик — {{ s.payer.name }}
      </p>
    </div>
    <FactList>
      <FactItem label="Обработка"><StatusBadge :tone="processing.tone">{{ processing.label }}</StatusBadge></FactItem>
      <FactItem label="Оплата"><StatusBadge :tone="payment.tone">{{ payment.label }}</StatusBadge></FactItem>
    </FactList>
  </div>
</template>

<style scoped>
.order-header {
  display: flex;
  flex-wrap: wrap;
  align-items: end;
  justify-content: space-between;
  gap: var(--sp-3) var(--sp-6);
  padding: var(--sp-3) 0 var(--sp-4);
}

.order-header__title {
  display: flex;
  align-items: center;
  gap: var(--sp-1);
}

.order-header__title h1 {
  font-size: var(--fs-xl);
}

.order-header__meta {
  color: var(--ink-2);
}

@container (width >= 45rem) {
  .order-header {
    padding: var(--sp-5) 0;
  }
}
</style>
