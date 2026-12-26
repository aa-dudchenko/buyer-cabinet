<script setup lang="ts">
import ThemeToggle from './ThemeToggle.vue';

defineProps<{ payerName?: string }>();
</script>

<template>
  <header class="app-header">
    <div class="app-header__inner">
      <a class="app-header__brand" href="./">
        <svg viewBox="0 0 24 24" width="24" height="24" aria-hidden="true">
          <circle cx="12" cy="12" r="9" fill="none" stroke="var(--accent)" stroke-width="5" />
        </svg>
        <span><b>Учебный поставщик</b> <span class="app-header__product">Кабинет покупателя</span></span>
      </a>
      <div class="app-header__side">
        <span v-if="payerName" class="app-header__account">{{ payerName }}</span>
        <ThemeToggle class="app-header__theme" />
      </div>
    </div>
  </header>
</template>

<style scoped>
.app-header {
  border-bottom: 1px solid var(--line);
}

.app-header__inner {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: var(--sp-4);
  max-width: var(--page-max);
  min-height: 48px;
  margin: 0 auto;
  padding: 0 var(--gutter);
}

.app-header__brand {
  display: flex;
  flex: none;
  align-items: center;
  gap: var(--sp-2);
  min-height: var(--control);
  text-decoration: none;
}

.app-header__brand > span {
  line-height: 1.3;
}

.app-header__brand b {
  font-weight: var(--fw-bold);
}

.app-header__product {
  margin-left: var(--sp-2);
  color: var(--ink-3);
}

.app-header__side {
  display: flex;
  align-items: center;
  gap: var(--sp-3);
  min-width: 0;
}

/* иконка, а не её зона нажатия, стоит по краю страницы */
.app-header__theme {
  margin-right: calc((18px - var(--control-s)) / 2);
}

.app-header__account {
  overflow: hidden;
  color: var(--ink-2);
  text-overflow: ellipsis;
  white-space: nowrap;
}

@media (max-width: 719px) {
  .app-header__product {
    display: block;
    margin-left: 0;
    font-size: var(--fs-s);
    line-height: 1.2;
  }

  .app-header__account {
    display: none;
  }
}
</style>
