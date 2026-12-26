<script setup lang="ts">
import type { OrderSnapshot } from '../domain/types';
import CopyButton from './ui/CopyButton.vue';
import FactItem from './ui/FactItem.vue';
import FactList from './ui/FactList.vue';
import InfoSection from './ui/InfoSection.vue';

defineProps<{ s: OrderSnapshot }>();
</script>

<template>
  <InfoSection title="Плательщик">
    <p class="requisites__name">{{ s.payer.name }}</p>
    <FactList>
      <FactItem label="ИНН">
        <span class="num">{{ s.payer.inn }}</span>
        <CopyButton :value="s.payer.inn" label="ИНН" />
      </FactItem>
      <FactItem label="КПП">
        <span class="num">{{ s.payer.kpp }}</span>
        <CopyButton :value="s.payer.kpp" label="КПП" />
      </FactItem>
      <FactItem label="Адрес" wide>{{ s.payer.address }}</FactItem>
      <FactItem label="Email для документов" wide>
        <a :href="`mailto:${s.payer.email}`">{{ s.payer.email }}</a>
      </FactItem>
      <FactItem label="Поставщик" wide>{{ s.supplierName }}</FactItem>
    </FactList>
    <p class="requisites__hint">Счёт выставляется на эти реквизиты. Если в них ошибка, напишите менеджеру до оплаты.</p>
    <p v-if="s.payer.note" class="small">{{ s.payer.note }}</p>
  </InfoSection>
</template>

<style scoped>
.requisites__name {
  font-weight: var(--fw-medium);
}

.requisites__hint {
  color: var(--ink-2);
}
</style>
