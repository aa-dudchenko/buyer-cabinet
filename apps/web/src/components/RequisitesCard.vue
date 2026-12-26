<script setup lang="ts">
import type { OrderSnapshot } from '../domain/types';
import CopyButton from './ui/CopyButton.vue';
import StatusBadge from './ui/StatusBadge.vue';

defineProps<{ s: OrderSnapshot }>();
</script>

<template>
  <section class="card card-pad info-card" aria-labelledby="payer-title">
    <div class="info-card__head">
      <h2 id="payer-title" class="section-title">Плательщик</h2>
      <StatusBadge v-if="s.payer.isFictional" tone="neutral" :dot="false">Учебные реквизиты</StatusBadge>
    </div>
    <p class="requisites__name">{{ s.payer.name }}</p>
    <dl class="requisites">
      <div>
        <dt>ИНН</dt>
        <dd>
          <span class="num">{{ s.payer.inn }}</span>
          <CopyButton :value="s.payer.inn" label="ИНН" />
        </dd>
      </div>
      <div>
        <dt>КПП</dt>
        <dd>
          <span class="num">{{ s.payer.kpp }}</span>
          <CopyButton :value="s.payer.kpp" label="КПП" />
        </dd>
      </div>
      <div class="requisites__wide">
        <dt>Адрес</dt>
        <dd>{{ s.payer.address }}</dd>
      </div>
      <div class="requisites__wide">
        <dt>Email для документов</dt>
        <dd><a :href="`mailto:${s.payer.email}`">{{ s.payer.email }}</a></dd>
      </div>
      <div class="requisites__wide">
        <dt>Поставщик</dt>
        <dd>{{ s.supplierName }}</dd>
      </div>
    </dl>
    <p class="info-card__hint">
      Счёт выставляется на эти реквизиты. Если что-то неверно — напишите менеджеру до оплаты, счёт переоформим.
    </p>
    <p v-if="s.payer.note" class="info-card__fine">{{ s.payer.note }}</p>
  </section>
</template>

<style scoped>
.requisites__name {
  font-size: 16px;
  font-weight: 650;
}

.requisites {
  display: grid;
  grid-template-columns: 1fr 1fr;
  gap: 10px 16px;
  margin: 0;
}

.requisites div {
  min-width: 0;
}

.requisites__wide {
  grid-column: 1 / -1;
}

.requisites dt {
  font-size: 12px;
  color: var(--text-3);
}

.requisites dd {
  margin: 0;
  display: flex;
  align-items: center;
  gap: 2px;
  min-height: 30px;
  overflow-wrap: anywhere;
}

</style>
