<script setup lang="ts">
import { SUPPLIER } from '@bc/shared';
import { ref } from 'vue';
import { Eye, Moon, Sun } from '@lucide/vue';
import { useTheme } from '../composables/useTheme';
import { useVision } from '../composables/useVision';
import BaseButton from './ui/BaseButton.vue';
import IconButton from './ui/IconButton.vue';
import VisionPanel from './VisionPanel.vue';

defineProps<{ payerName?: string }>();

const { theme, choose: chooseTheme, toggle: toggleTheme } = useTheme();
const { vision, toggle: toggleVision, change: changeVision } = useVision();

// настройки раскрыты, только когда режим включили сейчас: при следующих визитах они не отодвигают заявку
const switchedNow = ref(false);

function switchVision() {
  switchedNow.value = true;
  toggleVision();
}
</script>

<template>
  <header class="app-header">
    <div class="app-header__inner">
      <a class="app-header__brand" href="./">
        <svg viewBox="0 0 24 24" width="24" height="24" aria-hidden="true">
          <circle cx="12" cy="12" r="9" fill="none" stroke="var(--accent)" stroke-width="5" />
        </svg>
        <span><b>{{ SUPPLIER.brand }}</b> <span class="app-header__product">Кабинет покупателя</span></span>
      </a>
      <div class="app-header__side">
        <span v-if="payerName" class="app-header__account">{{ payerName }}</span>
        <BaseButton variant="quiet" class="app-header__vision" data-testid="vision-toggle" @click="switchVision">
          <Eye :size="18" aria-hidden="true" />
          <span class="app-header__vision-text">{{ vision ? 'Обычная версия' : 'Для слабовидящих' }}</span>
        </BaseButton>
        <!-- в режиме для слабовидящих цвета выбирают в его настройках -->
        <IconButton
          v-if="!vision"
          class="app-header__theme"
          :label="theme === 'dark' ? 'Включить светлую тему' : 'Включить тёмную тему'"
          data-testid="theme-toggle"
          @click="toggleTheme"
        >
          <Sun v-if="theme === 'dark'" :size="18" aria-hidden="true" />
          <Moon v-else :size="18" aria-hidden="true" />
        </IconButton>
      </div>
    </div>
    <VisionPanel v-if="vision" :settings="vision" :theme="theme" :open="switchedNow" @change="changeVision" @theme="chooseTheme" />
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
  min-height: 3rem;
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
  gap: var(--sp-3) var(--sp-4);
  min-width: 0;
}

.app-header__vision {
  flex: none;
}

:root[data-vision] .app-header__inner {
  flex-wrap: wrap;
  gap: 0 var(--sp-5);
  padding-block: var(--sp-2);
}

:root[data-vision] .app-header__brand,
:root[data-vision] .app-header__vision {
  flex: 0 1 auto;
}

:root[data-vision] .app-header__account {
  white-space: normal;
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

@container (width < 45rem) {
  .app-header__product {
    display: block;
    margin-left: 0;
    font-size: var(--fs-s);
    line-height: 1.2;
  }

  .app-header__account {
    display: none;
  }

  /* на телефоне в обычной версии — только иконка; подпись остаётся для скринридера */
  :root:not([data-vision]) .app-header__vision {
    min-width: var(--control);
  }

  :root:not([data-vision]) .app-header__vision-text {
    position: absolute;
    width: 1px;
    height: 1px;
    overflow: hidden;
    clip-path: inset(50%);
    white-space: nowrap;
  }
}
</style>
