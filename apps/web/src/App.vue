<script setup lang="ts">
import type { Decision, DemoActionId, ScenarioId } from '@bc/shared';
import { nextTick } from 'vue';
import AppHeader from './components/AppHeader.vue';
import DemoBar from './components/DemoBar.vue';
import HistoryCard from './components/HistoryCard.vue';
import ItemsSection from './components/ItemsSection.vue';
import ManagerCard from './components/ManagerCard.vue';
import MobileBar from './components/MobileBar.vue';
import OrderHeader from './components/OrderHeader.vue';
import OrderStepper from './components/OrderStepper.vue';
import RequisitesCard from './components/RequisitesCard.vue';
import StatusPanel from './components/StatusPanel.vue';
import SummaryCard from './components/SummaryCard.vue';
import SkeletonBlock from './components/ui/SkeletonBlock.vue';
import ToastRegion from './components/ui/ToastRegion.vue';
import { useOrder } from './composables/useOrder';
import { provideNotify, useToast } from './composables/useToast';

const REPO_URL = 'https://github.com/aa-dudchenko/buyer-cabinet';

const { toast, showToast } = useToast();
provideNotify(showToast);
const { snapshot, scenario, demoActions, pending, mode, canReconnect, answer, reportPayment, act, goTo, reconnect } = useOrder(showToast);

/**
 * Пока ждём ответ, кнопка заблокирована, и браузер снимает с неё фокус. Возвращаем его на место,
 * а если кнопка исчезла вместе со старым статусом — ставим на заголовок нового.
 */
async function keepFocus(run: () => Promise<boolean>): Promise<boolean> {
  const trigger = document.activeElement;
  const done = await run();
  await nextTick();
  const target = trigger instanceof HTMLButtonElement && trigger.isConnected ? trigger : document.getElementById('status-title');
  target?.focus({ preventScroll: true });
  return done;
}

const onDemoAction = (id: DemoActionId) => keepFocus(() => act(id));
const onScenario = (id: ScenarioId) => keepFocus(() => goTo(id));

async function onAnswer(value: Decision) {
  if (!(await keepFocus(() => answer(value)))) return;
  showToast(
    value === 'invoice_now'
      ? 'Ответ принят. Счёт на подобранные позиции выставлен — его можно скачать.'
      : 'Ответ принят. Дождёмся всех позиций и выставим один счёт.',
  );
}

async function onReportPayment() {
  if (!(await keepFocus(reportPayment))) return;
  showToast('Спасибо! Проверим поступление платежа. Статус обновится на этой странице.');
}
</script>

<template>
  <div class="viewport">
    <div class="layout">
      <a class="skip-link" href="#main">К содержимому</a>
      <DemoBar
        :current="scenario"
        :actions="demoActions"
        :pending="pending"
        :mode="mode"
        :can-reconnect="canReconnect"
        @change="onScenario"
        @act="onDemoAction"
        @reconnect="reconnect"
      />
      <AppHeader :payer-name="snapshot?.payer.name" />

      <main id="main" class="page" tabindex="-1">
        <template v-if="snapshot">
          <OrderHeader :s="snapshot" />
          <OrderStepper v-if="snapshot.processing !== 'cancelled'" :s="snapshot" />
          <div class="layout-top">
            <StatusPanel :s="snapshot" :pending="pending" @answer="onAnswer" @report-payment="onReportPayment" />
            <SummaryCard :s="snapshot" />
          </div>
          <ItemsSection :s="snapshot" />
          <div class="layout-bottom">
            <HistoryCard :s="snapshot" />
            <RequisitesCard :s="snapshot" />
            <ManagerCard :order-number="snapshot.number" />
          </div>
        </template>

        <div v-else class="loading" role="status">
          <span class="visually-hidden">Загружаем заявку</span>
          <SkeletonBlock :height="48" :width="320" />
          <SkeletonBlock :height="56" />
          <div class="layout-top">
            <SkeletonBlock :height="240" />
            <SkeletonBlock :height="240" />
          </div>
          <SkeletonBlock :height="480" />
        </div>
      </main>

      <footer class="app-footer">
        <div class="app-footer__inner">
          <span>Прототип кабинета покупателя. Данные учебные, реквизиты вымышленные, счёт не для оплаты.</span>
          <a :href="REPO_URL" target="_blank" rel="noreferrer">Исходный код на GitHub</a>
        </div>
      </footer>
    </div>
  </div>

  <MobileBar v-if="snapshot" :s="snapshot" />

  <ToastRegion :toast="toast" />
</template>

<style scoped>
.skip-link {
  position: absolute;
  top: -100px;
  left: var(--sp-3);
  z-index: var(--z-skip);
  padding: var(--sp-2) var(--sp-4);
  background: var(--ink);
  color: var(--paper);
}

.skip-link:focus {
  top: var(--sp-3);
}

main:focus {
  outline: none;
}

.page {
  min-height: 70vh;
}

.layout-top {
  display: grid;
  grid-template-columns: minmax(0, 1fr);
  gap: var(--sp-5);
  margin-top: var(--sp-5);
}

.layout-bottom {
  display: grid;
  grid-template-columns: minmax(0, 1fr);
  gap: var(--sp-6);
  margin-top: var(--sp-6);
  padding-top: var(--sp-4);
  border-top: 2px solid var(--rule);
}

@container (width >= 45rem) {
  .layout-top {
    grid-template-columns: minmax(0, 1fr) 16.5rem;
    gap: var(--sp-6);
  }

  .layout-bottom {
    grid-template-columns: minmax(0, 1.4fr) minmax(0, 1fr);
  }

  .layout-bottom > :first-child {
    grid-row: span 2;
  }
}

@container (width >= 65rem) {
  .layout-top {
    grid-template-columns: minmax(0, 1fr) 21.5rem;
    gap: var(--sp-7);
  }

  .layout-bottom {
    grid-template-columns: minmax(0, 1.6fr) minmax(0, 1fr) minmax(0, 1fr);
  }

  .layout-bottom > :first-child {
    grid-row: auto;
  }
}

.app-footer {
  border-top: 1px solid var(--line);
  font-size: var(--fs-s);
  color: var(--ink-3);
}

.app-footer__inner {
  display: flex;
  flex-wrap: wrap;
  justify-content: space-between;
  gap: var(--sp-2) var(--sp-5);
  max-width: var(--page-max);
  margin: 0 auto;
  padding: var(--sp-4) var(--gutter);
}

@media (width < 45rem) {
  /* место под закреплённую панель счёта */
  .viewport:has(+ .mobile-bar) .app-footer {
    padding-bottom: 72px;
  }
}

.loading {
  display: grid;
  gap: var(--sp-4);
  padding-top: var(--sp-5);
}
</style>
