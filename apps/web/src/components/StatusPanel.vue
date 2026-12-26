<script setup lang="ts">
import { formatDay, positions, type Decision } from '@bc/shared';
import { computed } from 'vue';
import { STAGES, countItems, describeStatus } from '../domain/statusModel';
import type { OrderSnapshot } from '../domain/types';
import InvoiceDownload from './InvoiceDownload.vue';
import BaseButton from './ui/BaseButton.vue';
import CopyButton from './ui/CopyButton.vue';
import DisclosureBlock from './ui/DisclosureBlock.vue';
import FactItem from './ui/FactItem.vue';
import FactList from './ui/FactList.vue';

/** Что происходит → что нужно от покупателя → что дальше. */
const props = defineProps<{ s: OrderSnapshot; pending?: boolean }>();
const emit = defineEmits<{ answer: [value: Decision]; 'report-payment': [] }>();

const copy = computed(() => describeStatus(props.s));
const needsAction = computed(() => copy.value.action === 'decision' || copy.value.action === 'pay');
// тире не начинает строку, номера счёта и трека не рвутся по дефису
const title = computed(() => copy.value.title.replace(/ —/g, '\u00a0—'));
const textParts = computed(() => copy.value.text.split(/([A-Z]+(?:-[A-Z0-9]+)+)/));
const matchedCount = computed(() => countItems(props.s.items).matched);
</script>

<template>
  <section class="status-panel" aria-labelledby="status-title">
    <!-- tabindex: сюда переводим фокус, когда нажатая кнопка исчезла вместе со старым статусом -->
    <h2 id="status-title" class="status-panel__title" tabindex="-1">{{ title }}</h2>
    <p class="status-panel__text">
      <template v-for="(part, i) in textParts" :key="i"><span v-if="i % 2" class="nowrap">{{ part }}</span><template v-else>{{ part }}</template></template>
    </p>

    <div class="your-part" :class="{ 'your-part--action': needsAction }">
      <p v-if="needsAction" class="your-part__label">Ход за вами</p>
      <p class="your-part__text">{{ copy.yourPart }}</p>

      <div v-if="copy.action === 'decision'" class="your-part__actions">
        <BaseButton variant="primary" :disabled="pending" @click="emit('answer', 'invoice_now')">
          Да, выставить счёт на {{ positions(matchedCount) }}
        </BaseButton>
        <BaseButton variant="secondary" :disabled="pending" @click="emit('answer', 'wait_all')">
          Нет, дождаться всех позиций
        </BaseButton>
      </div>

      <div v-else-if="copy.action === 'change_decision'" class="your-part__actions">
        <BaseButton variant="secondary" :disabled="pending" @click="emit('answer', 'invoice_now')">
          Выставить счёт на {{ positions(matchedCount) }} сейчас
        </BaseButton>
      </div>

      <div v-else-if="copy.action === 'pay' && s.invoice" class="your-part__actions">
        <InvoiceDownload :invoice="s.invoice" variant="primary" />
        <BaseButton variant="secondary" :disabled="pending" @click="emit('report-payment')">
          Сообщить об оплате
        </BaseButton>
      </div>
    </div>

    <FactList v-if="s.trackingNumber">
      <FactItem v-if="s.dates.shippedAt" label="Отгружено"><time :datetime="s.dates.shippedAt">{{ formatDay(s.dates.shippedAt) }}</time></FactItem>
      <FactItem v-if="s.dates.deliveredAt" label="Получено"><time :datetime="s.dates.deliveredAt">{{ formatDay(s.dates.deliveredAt) }}</time></FactItem>
      <FactItem label="Трек-номер">{{ s.trackingNumber }} <CopyButton :value="s.trackingNumber" label="трек-номер" /></FactItem>
    </FactList>

    <p v-if="copy.next" class="status-panel__text"><b>Что дальше.</b> {{ copy.next }}</p>

    <DisclosureBlock title="Как проходит заявка" class="help">
      <ol>
        <li v-for="stage in STAGES" :key="stage.id"><b>{{ stage.label }}.</b> {{ stage.description }}</li>
      </ol>
      <p>
        Оплата идёт отдельно от обработки: счёт можно скачать сразу после выставления, а комплектация начинается, когда
        деньги поступили. Если какая-то позиция ещё в подборе, на неё выставляется отдельный счёт — оплаченный счёт не
        меняется.
      </p>
    </DisclosureBlock>
  </section>
</template>

<style scoped>
.nowrap {
  display: inline-block; /* целиком на новую строку, а слишком длинный номер переносится внутри */
  overflow-wrap: anywhere;
}

.status-panel {
  display: grid;
  grid-template-columns: minmax(0, 1fr);
  gap: var(--sp-3);
  align-content: start;
}

.status-panel__title {
  font-size: var(--fs-xl);
}

.status-panel__title:focus {
  outline: none;
}

.status-panel__text {
  max-width: 68ch;
  color: var(--ink-2);
}

b {
  font-weight: var(--fw-bold);
  color: var(--ink);
}

.your-part__text {
  max-width: 62ch;
  font-weight: var(--fw-medium);
}

.your-part__actions {
  display: flex;
  flex-wrap: wrap;
  gap: var(--sp-2);
  margin-top: var(--sp-3);
}

/* единственная залитая область на странице */
.your-part--action {
  margin: var(--sp-1) calc(var(--gutter) * -1);
  padding: var(--sp-4) var(--gutter);
  background: var(--accent-soft);
}

.your-part__label {
  font-weight: var(--fw-bold);
  color: var(--accent);
}

.help ol {
  display: grid;
  gap: var(--sp-1);
}

.help p {
  margin-top: var(--sp-3);
}

.help :is(ol, p) {
  max-width: 68ch;
  color: var(--ink-2);
}

@container (width >= 45rem) {
  .your-part--action {
    margin: var(--sp-1) 0;
  }
}

@container (width < 45rem) {
  .your-part__actions > * {
    flex: 1 1 100%;
  }
}
</style>
