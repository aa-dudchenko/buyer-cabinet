<script setup lang="ts">
import { ChevronRight } from '@lucide/vue';
import { computed } from 'vue';
import { formatDay, positions } from '../domain/format';
import { PAYMENT_BADGE, PROCESSING_BADGE } from '../domain/statusModel';
import type { OrderSnapshot } from '../domain/types';
import CopyButton from './ui/CopyButton.vue';
import StatusBadge from './ui/StatusBadge.vue';

const props = defineProps<{ s: OrderSnapshot }>();

const processing = computed(() => PROCESSING_BADGE[props.s.processing]);
const payment = computed(() => PAYMENT_BADGE[props.s.payment]);
</script>

<template>
  <div class="order-header">
    <nav class="order-header__crumbs" aria-label="Навигация">
      <span>Мои заявки</span>
      <ChevronRight :size="14" aria-hidden="true" />
      <span aria-current="page">№ {{ s.number }}</span>
    </nav>
    <div class="order-header__row">
      <div>
        <h1 class="order-header__title">
          Заявка <span class="num">№ {{ s.number }}</span>
          <CopyButton :value="s.number" label="номер заявки" />
        </h1>
        <p class="order-header__meta">
          от {{ formatDay(s.createdAt) }} · {{ positions(s.items.length) }} · плательщик {{ s.payer.name }}
        </p>
      </div>
      <dl class="order-header__statuses">
        <div>
          <dt>Заявка</dt>
          <dd><StatusBadge :tone="processing.tone">{{ processing.label }}</StatusBadge></dd>
        </div>
        <div>
          <dt>Оплата</dt>
          <dd><StatusBadge :tone="payment.tone">{{ payment.label }}</StatusBadge></dd>
        </div>
      </dl>
    </div>
  </div>
</template>

<style scoped>
.order-header {
  padding: 20px 0 20px;
}

.order-header__crumbs {
  display: flex;
  align-items: center;
  gap: 6px;
  font-size: 13px;
  color: var(--text-3);
  margin-bottom: 8px;
}

.order-header__row {
  display: flex;
  align-items: flex-end;
  justify-content: space-between;
  gap: 16px 24px;
  flex-wrap: wrap;
}

.order-header__title {
  display: flex;
  align-items: center;
  gap: 8px;
  font-size: 30px;
  font-weight: 700;
}

.order-header__meta {
  margin-top: 4px;
  color: var(--text-2);
}

.order-header__statuses {
  display: flex;
  gap: 16px;
  margin: 0;
}

.order-header__statuses dt {
  font-size: 12px;
  color: var(--text-3);
  margin-bottom: 4px;
}

.order-header__statuses dd {
  margin: 0;
}

@media (max-width: 760px) {
  .order-header {
    padding: 16px 0;
  }

  .order-header__title {
    font-size: 24px;
  }

  .order-header__statuses {
    width: 100%;
  }
}
</style>
