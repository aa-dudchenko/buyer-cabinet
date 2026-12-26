<script setup lang="ts">
import { formatDay, formatRub, positions } from '@bc/shared';
import { Check, ExternalLink } from '@lucide/vue';
import { computed } from 'vue';
import { countItems, describeStatus, describeTotal } from '../domain/statusModel';
import type { OrderSnapshot } from '../domain/types';
import InvoiceDownload from './InvoiceDownload.vue';
import BaseButton from './ui/BaseButton.vue';

/** Сумма, движение оплаты и счёт. */
const props = defineProps<{ s: OrderSnapshot }>();

const total = computed(() => describeTotal(props.s));
const counts = computed(() => countItems(props.s.items));
const cancelled = computed(() => props.s.processing === 'cancelled');
/** Пока ждём оплату, скачивание — главная кнопка в панели статуса; второй такой же рядом не нужно. */
const downloadIsNearby = computed(() => describeStatus(props.s).action === 'pay');

const paySteps = computed(() => {
  const { payment: p, dates } = props.s;
  const steps = [
    { label: 'Счёт выставлен', done: p !== 'not_invoiced', date: dates.invoicedAt },
    { label: 'Вы сообщили об оплате', done: p === 'verifying' || Boolean(dates.paymentReportedAt), date: dates.paymentReportedAt },
    { label: 'Деньги зачислены', done: p === 'paid', date: dates.paidAt },
  ];
  // деньги пришли и без сообщения покупателя — ждать его уже незачем
  return p === 'paid' ? steps.filter((step) => step.done) : steps;
});
</script>

<template>
  <section class="summary" aria-label="Сумма и оплата">
    <div>
      <p class="summary__caption">{{ total.caption }}</p>
      <p v-if="!cancelled" class="summary__amount num" data-testid="order-total">
        {{ total.amountKopecks === null ? '—' : formatRub(total.amountKopecks) }}
      </p>
      <p v-if="!cancelled" class="summary__matched">
        Подобрано {{ counts.matched }} из {{ counts.total }}<template v-if="counts.excluded">, исключено {{ counts.excluded }}</template>
      </p>
      <p class="summary__note">{{ total.note }}</p>
    </div>

    <ol v-if="s.invoice" class="pay-track" aria-label="Оплата">
      <li v-for="step in paySteps" :key="step.label" :class="{ 'is-done': step.done }">
        <Check v-if="step.done" :size="16" aria-hidden="true" />
        <span v-else class="pay-track__empty" aria-hidden="true" />
        <span>{{ step.label }}<span v-if="!step.done" class="visually-hidden"> — ещё нет</span></span>
        <time v-if="step.done && step.date" class="pay-track__date num" :datetime="step.date">{{ formatDay(step.date) }}</time>
      </li>
    </ol>

    <div class="summary__invoice">
      <template v-if="s.invoice">
        <h3 class="summary__doc-title">Счёт {{ s.invoice.number }}</h3>
        <p class="small">
          PDF, {{ positions(s.invoice.itemsCount) }}<template v-if="s.invoice.isTraining">. Учебный — не для реальной оплаты</template>
        </p>
        <div class="summary__doc-actions">
          <InvoiceDownload v-if="!downloadIsNearby" :invoice="s.invoice" variant="secondary" />
          <BaseButton variant="quiet" :href="s.invoice.href" target="_blank" rel="noreferrer">
            Открыть в браузере <ExternalLink :size="14" aria-hidden="true" />
          </BaseButton>
        </div>
      </template>
      <p v-else class="summary__note">
        {{ cancelled ? 'Действующего счёта нет.' : 'Счёта пока нет. Когда его выставят, он появится здесь.' }}
      </p>
    </div>
  </section>
</template>

<style scoped>
.summary {
  display: grid;
  gap: var(--sp-4);
  align-content: start;
}

.summary > * + * {
  padding-top: var(--sp-4);
  border-top: 1px solid var(--line);
}

.summary__caption {
  font-weight: var(--fw-medium);
}

.summary__amount {
  overflow-wrap: anywhere;
  white-space: normal; /* миллиардная сумма переносится, а не раздвигает страницу */
  font-size: var(--fs-2xl);
  font-weight: var(--fw-bold);
  line-height: 1.25;
}

.summary__matched {
  color: var(--ink-2);
}

.summary__note {
  color: var(--ink-2);
}

.summary__matched + .summary__note {
  margin-top: var(--sp-2);
}

.pay-track {
  display: grid;
  gap: var(--sp-2);
  color: var(--ink-3);
}

.pay-track li {
  display: grid;
  grid-template-columns: 1rem 1fr auto;
  gap: var(--sp-2);
  align-items: center;
}

@container (width < 20rem) {
  .pay-track li {
    grid-template-columns: 1.25rem 1fr;
  }

  .pay-track__date {
    grid-column: 2;
  }
}

.pay-track .is-done {
  color: var(--ink);
}

.pay-track svg {
  color: var(--done);
}

.pay-track__empty {
  width: 8px;
  height: 2px;
  margin: 0 var(--sp-1);
  background: var(--line-strong);
}

.pay-track__date {
  color: var(--ink-3);
}

.summary__doc-title {
  font-size: var(--fs-m);
}

.summary__doc-actions {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: var(--sp-1) var(--sp-4);
  margin-top: var(--sp-2);
}
</style>
