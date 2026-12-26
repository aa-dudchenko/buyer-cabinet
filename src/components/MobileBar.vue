<script setup lang="ts">
import { computed } from 'vue';
import { formatRub } from '../domain/money';
import { describeTotal } from '../domain/statusModel';
import type { OrderSnapshot, PaymentStatus } from '../domain/types';
import InvoiceDownload from './InvoiceDownload.vue';

/** Нижняя панель на телефоне: сумма и счёт всегда под рукой при прокрутке длинного списка. */
const props = defineProps<{ s: OrderSnapshot }>();

const CAPTION: Record<PaymentStatus, string> = {
  not_invoiced: 'Сумма',
  awaiting_payment: 'К оплате',
  verifying: 'Проверяем оплату',
  paid: 'Оплачено',
};

const amount = computed(() => describeTotal(props.s).amountKopecks);
</script>

<template>
  <div v-if="s.invoice && amount !== null" class="mobile-bar" aria-label="Счёт">
    <div>
      <p class="mobile-bar__caption">{{ CAPTION[s.payment] }}</p>
      <p class="mobile-bar__amount num">{{ formatRub(amount) }}</p>
    </div>
    <InvoiceDownload :invoice="s.invoice" label="Счёт PDF" class="btn btn-primary" data-testid="mobile-invoice" />
  </div>
</template>

<style scoped>
.mobile-bar {
  display: none;
}

@media (max-width: 760px) {
  .mobile-bar {
    position: fixed;
    inset: auto 0 0 0;
    z-index: 20;
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 12px;
    padding: 10px 16px calc(10px + env(safe-area-inset-bottom));
    background: rgba(255, 255, 255, 0.96);
    backdrop-filter: blur(8px);
    border-top: 1px solid var(--border);
    box-shadow: 0 -4px 16px rgba(16, 24, 40, 0.06);
  }

  .mobile-bar__caption {
    font-size: 12px;
    color: var(--text-3);
  }

  .mobile-bar__amount {
    font-size: 19px;
    font-weight: 750;
    line-height: 1.2;
  }
}
</style>
