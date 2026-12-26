<script setup lang="ts">
import {
  Ban,
  Check,
  CircleCheck,
  CreditCard,
  Hourglass,
  Inbox,
  MessageCircleQuestion,
  Package,
  PackageCheck,
  Receipt,
  RotateCcw,
  Search,
  Truck,
} from '@lucide/vue';
import { computed, ref, watch, type Component } from 'vue';
import { positions } from '../domain/format';
import { countItems, describeStatus } from '../domain/statusModel';
import type { OrderSnapshot } from '../domain/types';
import InvoiceDownload from './InvoiceDownload.vue';
import OrderStepper from './OrderStepper.vue';

const props = defineProps<{ s: OrderSnapshot }>();
const emit = defineEmits<{ 'issue-invoice-now': []; 'report-payment': [] }>();

const copy = computed(() => describeStatus(props.s));
const needsAction = computed(() => copy.value.action !== 'none');
const matchedCount = computed(() => countItems(props.s.items).matched);

const icon = computed<Component>(() => {
  switch (props.s.processing) {
    case 'received':
      return Inbox;
    case 'matching':
      return Search;
    case 'awaiting_decision':
      return MessageCircleQuestion;
    case 'invoiced':
      return props.s.payment === 'verifying' ? Hourglass : Receipt;
    case 'assembling':
      return Package;
    case 'shipped':
      return Truck;
    case 'completed':
      return PackageCheck;
    case 'cancelled':
      return Ban;
  }
});

// ответ «дождаться всех позиций» — локальный: в прототипе он не меняет статус заявки
const waitAll = ref(false);
watch(
  () => props.s.processing,
  () => (waitAll.value = false),
);
</script>

<template>
  <section class="card status-panel" :class="`tone-edge-${copy.tone}`" aria-labelledby="status-title">
    <div class="status-panel__body">
      <p class="eyebrow">Что сейчас происходит</p>
      <div class="status-panel__headline">
        <span class="status-panel__icon" :class="`icon-${copy.tone}`" aria-hidden="true">
          <component :is="icon" :size="22" />
        </span>
        <h2 id="status-title" class="status-panel__title">{{ copy.title }}</h2>
      </div>
      <p class="status-panel__text">{{ copy.text }}</p>

      <div class="your-part" :class="{ 'your-part--action': needsAction }">
        <p class="your-part__label">{{ needsAction ? 'Нужно от вас' : 'Ваше участие' }}</p>
        <p class="your-part__text">
          <CircleCheck v-if="!needsAction" :size="17" aria-hidden="true" />
          {{ copy.yourPart }}
        </p>

        <template v-if="copy.action === 'decision'">
          <div v-if="waitAll" class="your-part__answer" role="status">
            <p>
              <Check :size="16" aria-hidden="true" /> Ответ отправлен менеджеру: <b>дождаться всех позиций</b>. Выставим один
              счёт, когда подберём оставшиеся товары.
            </p>
            <button type="button" class="btn btn-ghost btn-sm" @click="waitAll = false">
              <RotateCcw :size="15" aria-hidden="true" /> Изменить ответ
            </button>
          </div>
          <div v-else class="your-part__actions">
            <button type="button" class="btn btn-primary" @click="emit('issue-invoice-now')">
              Да, выставить счёт на {{ positions(matchedCount) }}
            </button>
            <button type="button" class="btn btn-secondary" @click="waitAll = true">Нет, дождаться всех позиций</button>
          </div>
        </template>

        <div v-else-if="copy.action === 'pay' && s.invoice" class="your-part__actions">
          <InvoiceDownload :invoice="s.invoice" class="btn btn-primary" />
          <button type="button" class="btn btn-secondary" @click="emit('report-payment')">
            <CreditCard :size="18" aria-hidden="true" />
            Сообщить об оплате
          </button>
        </div>
      </div>

      <p v-if="copy.next" class="status-panel__next"><span>Что дальше.</span> {{ copy.next }}</p>
    </div>

    <OrderStepper :s="s" />
  </section>
</template>

<style scoped>
.status-panel {
  position: relative;
  overflow: hidden;
  display: flex;
  flex-direction: column;
}

.status-panel::before {
  content: '';
  position: absolute;
  inset: 0 0 auto 0;
  height: 4px;
  background: var(--edge, var(--border-strong));
}

.tone-edge-neutral { --edge: #98a2b3; }
.tone-edge-info { --edge: var(--info); }
.tone-edge-warning { --edge: var(--warning); }
.tone-edge-success { --edge: var(--success); }
.tone-edge-danger { --edge: var(--danger); }

.status-panel__body {
  padding: 24px 24px 20px;
  display: grid;
  gap: 12px;
}

.status-panel__headline {
  display: flex;
  align-items: center;
  gap: 12px;
}

.status-panel__icon {
  display: grid;
  place-items: center;
  width: 44px;
  height: 44px;
  flex: none;
  border-radius: 12px;
}

.icon-neutral { background: var(--neutral-soft); color: var(--neutral-text); }
.icon-info { background: var(--info-soft); color: var(--info-text); }
.icon-warning { background: var(--warning-soft); color: var(--warning); }
.icon-success { background: var(--success-soft); color: var(--success-text); }
.icon-danger { background: var(--danger-soft); color: var(--danger-text); }

.status-panel__title {
  font-size: 22px;
  font-weight: 700;
}

.status-panel__text {
  color: var(--text-2);
  max-width: 68ch;
}

.status-panel__next {
  color: var(--text-2);
  font-size: 14px;
  max-width: 72ch;
}

.status-panel__next span {
  font-weight: 650;
  color: var(--text);
}

/* ───────────── «Нужно от вас» ───────────── */

.your-part {
  border-radius: 12px;
  padding: 14px 16px;
  background: var(--surface-2);
  border: 1px solid var(--border);
  display: grid;
  gap: 6px;
}

.your-part--action {
  background: var(--warning-soft);
  border-color: var(--warning-border);
}

.your-part__label {
  font-size: 12px;
  font-weight: 700;
  letter-spacing: 0.05em;
  text-transform: uppercase;
  color: var(--text-3);
}

.your-part--action .your-part__label {
  color: var(--warning-text);
}

.your-part__text {
  display: flex;
  align-items: flex-start;
  gap: 8px;
  font-weight: 550;
}

.your-part__text svg {
  margin-top: 3px;
  color: var(--success);
  flex: none;
}

.your-part__actions {
  display: flex;
  flex-wrap: wrap;
  gap: 10px;
  margin-top: 8px;
}

.your-part__answer {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
  margin-top: 6px;
  padding: 10px 12px;
  border-radius: 10px;
  background: var(--surface);
  border: 1px solid var(--warning-border);
  font-size: 14px;
}

.your-part__answer svg {
  vertical-align: -3px;
  color: var(--success);
}

@media (max-width: 760px) {
  .status-panel__body {
    padding: 20px 18px 16px;
  }

  .status-panel__title {
    font-size: 19px;
  }

  .status-panel__icon {
    width: 38px;
    height: 38px;
  }

  .your-part__actions .btn {
    flex: 1 1 100%;
  }
}
</style>
