<script setup lang="ts">
import { RotateCcw } from '@lucide/vue';
import { computed } from 'vue';
import { assetUrl } from './api/orderApi';
import AppHeader from './components/AppHeader.vue';
import DemoBar from './components/DemoBar.vue';
import HistoryCard from './components/HistoryCard.vue';
import ItemsSection from './components/ItemsSection.vue';
import ManagerCard from './components/ManagerCard.vue';
import MobileBar from './components/MobileBar.vue';
import OrderHeader from './components/OrderHeader.vue';
import RequisitesCard from './components/RequisitesCard.vue';
import StatusPanel from './components/StatusPanel.vue';
import SummaryCard from './components/SummaryCard.vue';
import { useOrder } from './composables/useOrder';
import { useScenarioParam } from './composables/useScenarioParam';
import { useToast } from './composables/useToast';
import { buildSnapshot } from './domain/scenarios';

const ORDER_NUMBER = '853933';
const REPO_URL = 'https://github.com/__OWNER__/buyer-cabinet';

const { order, error, reload } = useOrder(ORDER_NUMBER);
const { scenario, setScenario } = useScenarioParam();
const { toast, showToast } = useToast();

/** Компоненты получают готовый снимок заявки — то, что в продакшене вернул бы API. */
const snapshot = computed(() => (order.value ? buildSnapshot(order.value, scenario.value, { resolveUrl: assetUrl }) : null));

function issueInvoiceNow() {
  setScenario('invoiced');
  showToast('Ответ отправлен. Менеджер выставил счёт на подобранные позиции.');
}

function reportPayment() {
  setScenario('verifying');
  showToast('Спасибо! Мы проверим поступление платежа и сообщим, когда деньги зачислятся.');
}
</script>

<template>
  <a class="skip-link" href="#main">К содержимому</a>
  <DemoBar :current="scenario" @change="setScenario" />
  <AppHeader :payer-name="order?.payer.name" />

  <main id="main" class="page" tabindex="-1">
    <div v-if="error" class="card card-pad error-state" role="alert">
      <h1 class="section-title">Не удалось открыть заявку</h1>
      <p class="muted">{{ error }}</p>
      <button type="button" class="btn btn-primary" @click="reload">
        <RotateCcw :size="16" aria-hidden="true" /> Попробовать снова
      </button>
    </div>

    <template v-else-if="snapshot">
      <OrderHeader :s="snapshot" />
      <div class="layout-top">
        <StatusPanel :s="snapshot" @issue-invoice-now="issueInvoiceNow" @report-payment="reportPayment" />
        <SummaryCard :s="snapshot" />
      </div>
      <ItemsSection :s="snapshot" />
      <div class="layout-bottom">
        <HistoryCard :s="snapshot" />
        <RequisitesCard :s="snapshot" />
        <ManagerCard :order-number="snapshot.number" />
      </div>
    </template>

    <div v-else class="loading" aria-busy="true" aria-label="Загружаем заявку">
      <div class="skeleton skeleton--title" />
      <div class="layout-top">
        <div class="skeleton skeleton--panel" />
        <div class="skeleton skeleton--panel" />
      </div>
      <div class="skeleton skeleton--table" />
    </div>
  </main>

  <footer class="app-footer">
    <div class="app-footer__inner">
      <span>Прототип кабинета покупателя · учебные данные, реквизиты вымышленные, счёт не для оплаты.</span>
      <a :href="REPO_URL" target="_blank" rel="noreferrer">Исходный код на GitHub</a>
    </div>
  </footer>

  <MobileBar v-if="snapshot" :s="snapshot" />

  <div class="toast-region" role="status" aria-live="polite">
    <!-- key перезапускает анимацию появления у каждого нового уведомления -->
    <div v-if="toast" :key="toast.id" class="toast">{{ toast.text }}</div>
  </div>
</template>

<style scoped>
.skip-link {
  position: absolute;
  left: 12px;
  top: -60px;
  z-index: 100;
  padding: 8px 14px;
  border-radius: 8px;
  background: var(--primary);
  color: #fff;
  font-weight: 600;
}

.skip-link:focus {
  top: 12px;
}

main:focus {
  outline: none;
}

.layout-top {
  display: grid;
  grid-template-columns: minmax(0, 1fr) 360px;
  gap: var(--gutter);
  align-items: stretch;
}

.layout-bottom {
  display: grid;
  grid-template-columns: minmax(0, 1.25fr) minmax(0, 1fr) minmax(0, 0.9fr);
  gap: var(--gutter);
  margin-top: var(--gutter);
  align-items: start;
}

@media (max-width: 1080px) {
  .layout-bottom {
    grid-template-columns: 1fr 1fr;
  }

  .layout-bottom > :first-child {
    grid-row: span 2;
  }
}

@media (max-width: 960px) {
  .layout-top {
    grid-template-columns: 1fr;
  }
}

@media (max-width: 760px) {
  .layout-bottom {
    grid-template-columns: 1fr;
  }

  .layout-bottom > :first-child {
    grid-row: auto;
  }
}

/* ───────────── Футер ───────────── */

.app-footer {
  border-top: 1px solid var(--border);
  background: var(--surface);
}

.app-footer__inner {
  max-width: var(--page-max);
  margin: 0 auto;
  padding: 18px var(--gutter);
  display: flex;
  flex-wrap: wrap;
  justify-content: space-between;
  gap: 8px 24px;
  font-size: 13px;
  color: var(--text-3);
}

@media (max-width: 760px) {
  /* место под фиксированную мобильную панель счёта */
  body:has(.mobile-bar) .app-footer {
    padding-bottom: 72px;
  }
}

/* ───────────── Уведомление ───────────── */

.toast-region {
  position: fixed;
  left: 50%;
  bottom: 24px;
  z-index: 50;
  transform: translateX(-50%);
  width: min(520px, calc(100% - 32px));
  pointer-events: none;
}

.toast {
  padding: 12px 16px;
  border-radius: 12px;
  background: #161b26;
  color: #fff;
  font-size: 14px;
  box-shadow: 0 12px 32px rgba(16, 24, 40, 0.25);
  animation: toast-in 0.25s ease-out;
}

@keyframes toast-in {
  from {
    opacity: 0;
    transform: translateY(8px);
  }
}

@media (max-width: 760px) {
  .toast-region {
    bottom: 84px;
  }
}

/* ───────────── Загрузка и ошибка ───────────── */

.loading {
  display: grid;
  gap: var(--gutter);
  padding-top: 24px;
}

.skeleton {
  border-radius: var(--radius);
  background: linear-gradient(90deg, #eceef2 0%, #f6f7f9 50%, #eceef2 100%);
  background-size: 200% 100%;
  animation: shimmer 1.4s infinite linear;
}

.skeleton--title {
  height: 64px;
  width: min(420px, 100%);
}

.skeleton--panel {
  height: 320px;
}

.skeleton--table {
  height: 420px;
}

@keyframes shimmer {
  to {
    background-position: -200% 0;
  }
}

.error-state {
  margin-top: 32px;
  display: grid;
  gap: 12px;
  justify-items: start;
  max-width: 560px;
}
</style>
