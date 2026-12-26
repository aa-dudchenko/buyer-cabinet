<script setup lang="ts">
import { Check, ExternalLink, FileText, Info } from '@lucide/vue';
import { computed } from 'vue';
import { formatDay, formatRub, positions } from '@bc/shared';
import { countItems, describeTotal, paymentBadge } from '../domain/statusModel';
import type { OrderSnapshot } from '../domain/types';
import InvoiceDownload from './InvoiceDownload.vue';
import StatusBadge from './ui/StatusBadge.vue';

const props = defineProps<{ s: OrderSnapshot }>();

const total = computed(() => describeTotal(props.s));
const counts = computed(() => countItems(props.s.items));
const progress = computed(() => (counts.value.total ? Math.round((counts.value.matched / counts.value.total) * 100) : 0));
const payment = computed(() => paymentBadge(props.s));

const paySteps = computed(() => {
  const { payment: p, dates } = props.s;
  return [
    { label: 'Счёт выставлен', done: p !== 'not_invoiced', date: dates.invoicedAt },
    { label: 'Вы оплатили', done: p === 'verifying' || p === 'paid', date: dates.paymentReportedAt },
    { label: 'Деньги зачислены', done: p === 'paid', date: dates.paidAt },
  ];
});
</script>

<template>
  <aside class="card summary" aria-label="Сумма и оплата">
    <section class="summary__block">
      <p class="eyebrow">Сумма</p>
      <p class="summary__amount num" :class="{ 'is-empty': total.amountKopecks === null }" data-testid="order-total">
        {{ total.amountKopecks === null ? '—' : formatRub(total.amountKopecks) }}
      </p>
      <p class="summary__caption">{{ total.caption }}</p>

      <div class="summary__progress">
        <div
          class="summary__bar"
          role="progressbar"
          :aria-valuemin="0"
          :aria-valuemax="counts.total"
          :aria-valuenow="counts.matched"
          aria-label="Подобрано позиций"
        >
          <span :style="{ width: `${progress}%` }" />
        </div>
        <p>
          Подобрано <b class="num">{{ counts.matched }} из {{ counts.total }}</b>
          <span v-if="counts.excluded > 0" class="muted"> · исключено {{ counts.excluded }}</span>
        </p>
      </div>

      <p class="summary__note" :class="{ 'is-final': total.isFinal }">
        <Check v-if="total.isFinal" :size="16" aria-hidden="true" />
        <Info v-else :size="16" aria-hidden="true" />
        <span>{{ total.note }}</span>
      </p>
    </section>

    <section class="summary__block" aria-labelledby="payment-title">
      <div class="summary__row">
        <h3 id="payment-title" class="eyebrow">Оплата</h3>
        <StatusBadge :tone="payment.tone">{{ payment.label }}</StatusBadge>
      </div>
      <p v-if="s.payment === 'not_invoiced'" class="summary__muted">
        {{
          s.processing === 'cancelled'
            ? 'Заявка отменена — оплачивать ничего не нужно.'
            : 'Оплачивать пока ничего не нужно — счёт появится, когда менеджер подберёт товары.'
        }}
      </p>
      <ol v-else class="pay-track">
        <li v-for="step in paySteps" :key="step.label" :class="{ 'is-done': step.done }">
          <span class="pay-track__dot" aria-hidden="true">
            <Check v-if="step.done" :size="11" :stroke-width="3.5" />
          </span>
          <span>{{ step.label }}</span>
          <span v-if="step.done && step.date" class="pay-track__date">{{ formatDay(step.date) }}</span>
          <span v-if="!step.done" class="visually-hidden"> — ещё нет</span>
        </li>
      </ol>
    </section>

    <section class="summary__block summary__invoice" aria-labelledby="invoice-title">
      <div class="summary__doc">
        <span class="summary__doc-icon" aria-hidden="true"><FileText :size="20" /></span>
        <div>
          <h3 id="invoice-title" class="summary__doc-title">{{ s.invoice ? `Счёт ${s.invoice.number}` : 'Счёт' }}</h3>
          <p class="summary__doc-meta">
            {{
              s.invoice
                ? `PDF · ${positions(s.invoice.itemsCount)} · ${formatRub(s.invoice.amountKopecks)}`
                : s.processing === 'cancelled'
                  ? 'Отозван вместе с заявкой'
                  : 'Появится после подбора товаров'
            }}
          </p>
        </div>
      </div>
      <template v-if="s.invoice">
        <div class="summary__doc-actions">
          <InvoiceDownload :invoice="s.invoice" class="btn btn-primary btn-block" />
          <a class="btn btn-ghost btn-sm" :href="s.invoice.href" target="_blank" rel="noreferrer">
            Открыть в браузере <ExternalLink :size="14" aria-hidden="true" />
          </a>
        </div>
        <p v-if="s.invoice.isTraining" class="summary__training">Учебный документ — не для реальной оплаты.</p>
      </template>
      <button v-else type="button" class="btn btn-block" disabled>
        {{ s.processing === 'cancelled' ? 'Счёта нет' : 'Счёт ещё не выставлен' }}
      </button>
    </section>
  </aside>
</template>

<style scoped>
.summary {
  display: flex;
  flex-direction: column;
}

.summary__block {
  padding: 20px 22px;
  display: grid;
  gap: 8px;
}

.summary__block + .summary__block {
  border-top: 1px solid var(--border);
}

.summary__amount {
  font-size: 34px;
  font-weight: 750;
  letter-spacing: -0.02em;
  line-height: 1.1;
}

.summary__amount.is-empty {
  color: var(--text-3);
}

.summary__caption {
  color: var(--text-2);
  font-size: 14px;
  font-weight: 550;
}

.summary__progress {
  display: grid;
  gap: 6px;
  margin-top: 6px;
  font-size: 14px;
  color: var(--text-2);
}

.summary__bar {
  height: 8px;
  border-radius: 999px;
  background: var(--neutral-soft);
  overflow: hidden;
  box-shadow: inset 0 0 0 1px var(--border);
}

.summary__bar span {
  display: block;
  height: 100%;
  border-radius: inherit;
  background: var(--success);
  transition: width 0.4s ease;
}

.summary__note {
  display: flex;
  gap: 8px;
  margin-top: 4px;
  padding: 10px 12px;
  border-radius: 10px;
  background: var(--info-soft);
  color: #1e3a8a;
  font-size: 13.5px;
  line-height: 1.45;
}

.summary__note svg {
  flex: none;
  margin-top: 2px;
}

.summary__note.is-final {
  background: var(--success-soft);
  color: var(--success-text);
}

.summary__row {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
}

.summary__muted {
  font-size: 14px;
  color: var(--text-2);
}

.pay-track {
  margin: 2px 0 0;
  padding: 0;
  list-style: none;
  display: grid;
  gap: 8px;
  font-size: 14px;
  color: var(--text-3);
}

.pay-track li {
  display: flex;
  align-items: center;
  gap: 10px;
}

.pay-track li.is-done {
  color: var(--text);
}

.pay-track__dot {
  display: grid;
  place-items: center;
  width: 18px;
  height: 18px;
  border-radius: 50%;
  border: 2px solid var(--border-strong);
  background: var(--surface);
  flex: none;
}

.is-done .pay-track__dot {
  background: var(--success);
  border-color: var(--success);
  color: #fff;
}

.pay-track__date {
  margin-left: auto;
  color: var(--text-3);
  font-size: 13px;
}

.summary__doc {
  display: flex;
  align-items: center;
  gap: 12px;
}

.summary__doc-icon {
  display: grid;
  place-items: center;
  width: 40px;
  height: 40px;
  border-radius: 10px;
  background: var(--danger-soft);
  color: var(--danger-text);
  flex: none;
}

.summary__doc-title {
  font-size: 15px;
  font-weight: 650;
}

.summary__doc-meta {
  font-size: 13px;
  color: var(--text-3);
}

.summary__doc-actions {
  display: grid;
  justify-items: center;
  gap: 4px;
  margin-top: 4px;
}

.summary__training {
  font-size: 12px;
  color: var(--text-3);
  text-align: center;
}
</style>
