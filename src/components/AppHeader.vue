<script setup lang="ts">
import { computed } from 'vue';

const props = defineProps<{ payerName?: string }>();

const initials = computed(() =>
  (props.payerName ?? '')
    .replace(/^(ООО|АО|ПАО|ИП)\s+/i, '')
    .split(/\s+/)
    .slice(0, 2)
    .map((w) => w[0])
    .join('')
    .toUpperCase(),
);
</script>

<template>
  <header class="app-header">
    <div class="app-header__inner">
      <a class="app-header__brand" href="./" aria-label="Учебный поставщик — кабинет покупателя">
        <span class="app-header__logo" aria-hidden="true">
          <svg viewBox="0 0 32 32" width="32" height="32">
            <rect width="32" height="32" rx="9" fill="currentColor" />
            <path d="M9 11.5h14M9 16h14M9 20.5h8" stroke="#fff" stroke-width="2.4" stroke-linecap="round" />
          </svg>
        </span>
        <span>
          <span class="app-header__name">Учебный поставщик</span>
          <span class="app-header__product">Кабинет покупателя</span>
        </span>
      </a>
      <div v-if="payerName" class="app-header__account">
        <span class="app-header__account-name">{{ payerName }}</span>
        <span class="app-header__avatar" aria-hidden="true">{{ initials }}</span>
      </div>
    </div>
  </header>
</template>

<style scoped>
.app-header {
  background: var(--surface);
  border-bottom: 1px solid var(--border);
}

.app-header__inner {
  max-width: var(--page-max);
  margin: 0 auto;
  padding: 12px var(--gutter);
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 16px;
}

.app-header__brand {
  display: flex;
  align-items: center;
  gap: 12px;
  color: var(--text);
  text-decoration: none;
  border-radius: 8px;
}

.app-header__logo {
  color: var(--primary);
  display: flex;
}

.app-header__name {
  display: block;
  font-weight: 700;
  font-size: 15px;
  line-height: 1.2;
}

.app-header__product {
  display: block;
  font-size: 13px;
  color: var(--text-3);
  line-height: 1.2;
}

.app-header__account {
  display: flex;
  align-items: center;
  gap: 10px;
  font-size: 14px;
  color: var(--text-2);
  min-width: 0;
}

.app-header__account-name {
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.app-header__avatar {
  display: grid;
  place-items: center;
  width: 34px;
  height: 34px;
  flex: none;
  border-radius: 50%;
  background: var(--primary-soft);
  color: var(--primary);
  font-weight: 700;
  font-size: 13px;
}


@media (max-width: 760px) {
  .app-header__account-name {
    display: none;
  }
}
</style>
