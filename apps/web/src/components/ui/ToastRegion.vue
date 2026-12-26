<script setup lang="ts">
import type { Toast } from '../../composables/useToast';

/** Одно уведомление: на компьютере внизу экрана, на телефоне вверху. Регион есть в разметке всегда, иначе скринридер не прочитает первое сообщение. */
defineProps<{ toast: Toast | null }>();
</script>

<template>
  <div class="toast-region" role="status" aria-live="polite">
    <Transition name="toast" mode="out-in">
      <div v-if="toast" :key="toast.id" class="toast" :class="`toast--${toast.tone}`">{{ toast.text }}</div>
    </Transition>
  </div>
</template>

<style scoped>
.toast-region {
  position: fixed;
  bottom: var(--sp-5);
  left: 50%;
  z-index: var(--z-toast);
  width: min(30rem, calc(100% - var(--gutter) * 2));
  transform: translateX(-50%);
  pointer-events: none;
}

.toast {
  padding: var(--sp-3) var(--sp-4);
  border-radius: var(--radius);
  background: var(--toast-bg);
  color: var(--toast-text);
  box-shadow: var(--shadow-float);
}

.toast--error {
  background: var(--toast-error);
}

.toast-enter-active,
.toast-leave-active {
  transition:
    opacity var(--transition),
    transform var(--transition);
}

.toast-enter-from,
.toast-leave-to {
  opacity: 0;
  transform: translateY(8px);
}

@media (width < 45rem) {
  /* сверху: внизу сообщение закрывало бы кнопку, которую просит нажать снова */
  .toast-region {
    top: var(--sp-3);
    bottom: auto;
  }

  /* край виден и на тёмной демо-панели */
  .toast {
    border: 1px solid var(--line-strong);
  }

  .toast-enter-from,
  .toast-leave-to {
    transform: translateY(-8px);
  }
}
</style>
