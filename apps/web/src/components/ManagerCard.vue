<script setup lang="ts">
import { Mail, Phone, UserRound } from '@lucide/vue';
import { computed } from 'vue';

const props = defineProps<{ orderNumber: string }>();
const mailto = computed(() => `mailto:sales@example.com?subject=${encodeURIComponent(`Заявка № ${props.orderNumber}`)}`);
</script>

<template>
  <section class="card card-pad info-card" aria-labelledby="manager-title">
    <h2 id="manager-title" class="section-title">Вопросы по заявке</h2>
    <div class="manager">
      <span class="manager__avatar" aria-hidden="true"><UserRound :size="20" /></span>
      <div>
        <p class="manager__name">Менеджер отдела продаж</p>
        <p class="manager__hours">Пн–Пт, 9:00–18:00 МСК</p>
      </div>
    </div>
    <div class="manager__actions">
      <a class="btn btn-secondary btn-sm" :href="mailto"><Mail :size="16" aria-hidden="true" /> Написать</a>
      <a class="btn btn-secondary btn-sm" href="tel:+70000000000"><Phone :size="16" aria-hidden="true" /> +7 000 000-00-00</a>
    </div>
    <p class="info-card__fine">Укажите номер заявки {{ orderNumber }} — так ответим быстрее.</p>
  </section>
</template>

<style scoped>
.manager {
  display: flex;
  align-items: center;
  gap: 12px;
}

.manager__avatar {
  display: grid;
  place-items: center;
  width: 42px;
  height: 42px;
  border-radius: 50%;
  background: var(--primary-soft);
  color: var(--primary);
  flex: none;
}

.manager__name {
  font-weight: 600;
}

.manager__hours {
  font-size: 13px;
  color: var(--text-3);
}

.manager__actions {
  display: flex;
  flex-wrap: wrap;
  gap: 8px;
}

</style>
