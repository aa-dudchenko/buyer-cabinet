<script setup lang="ts">
import { computed } from 'vue';
import { formatRub } from '@bc/shared';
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
  <section v-if="s.invoice && amount !== null" class="mobile-bar" aria-label="Счёт">
    <div>
      <p class="mobile-bar__caption">{{ CAPTION[s.payment] }}</p>
      <p class="mobile-bar__amount num">{{ formatRub(amount) }}</p>
    </div>
    <InvoiceDownload :invoice="s.invoice" label="Счёт PDF" variant="secondary" data-testid="mobile-invoice" />
  </section>
</template>

<style scoped>
.mobile-bar {
  display: none;
}

@media (width < 45rem) {
  .mobile-bar {
    position: fixed;
    inset: auto 0 0;
    z-index: var(--z-bar);
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: var(--sp-3);
    padding: var(--sp-2) var(--gutter) calc(var(--sp-2) + env(safe-area-inset-bottom));
    border-top: 1px solid var(--rule);
    background: var(--paper);
  }

  /* при крупном тексте панель закрыла бы пол-экрана; сумма и счёт есть на самой странице */
  :root[data-vision] .mobile-bar {
    display: none;
  }

  .mobile-bar__caption {
    font-size: var(--fs-s);
    color: var(--ink-3);
  }

  .mobile-bar__amount {
    font-size: var(--fs-l);
    font-weight: var(--fw-bold);
    line-height: 1.2;
  }
}
</style>
