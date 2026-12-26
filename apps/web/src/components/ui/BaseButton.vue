<script setup lang="ts">
/**
 * Кнопка. С `href` становится ссылкой с тем же видом.
 * primary — одно главное действие покупателя на экране, secondary — остальные действия, quiet — действие-ссылка в тексте.
 */
defineProps<{ variant: 'primary' | 'secondary' | 'quiet'; href?: string }>();
</script>

<template>
  <component :is="href ? 'a' : 'button'" class="btn" :class="`btn-${variant}`" :href="href" :type="href ? undefined : 'button'">
    <slot />
  </component>
</template>

<style scoped>
.btn {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  gap: var(--sp-2);
  min-height: var(--control);
  padding: var(--sp-2) var(--sp-4);
  border: 1px solid transparent;
  border-radius: var(--radius);
  background: transparent;
  font-size: var(--fs-m);
  font-weight: var(--fw-bold);
  line-height: 1.25;
  text-align: center;
  text-decoration: none;
  user-select: none;
  cursor: pointer;
  transition:
    background-color var(--transition),
    border-color var(--transition),
    color var(--transition),
    text-decoration-color var(--transition);
}

.btn :slotted(svg) {
  flex: none;
}

.btn-primary {
  background: var(--accent-fill);
  color: var(--on-accent);
}

.btn-primary:hover {
  background: var(--accent-fill-hover);
}

.btn-primary:active {
  background: var(--accent-fill-active);
}

.btn-secondary {
  border-color: var(--line-strong);
  background: var(--paper);
}

.btn-secondary:hover {
  border-color: var(--ink);
  background: var(--sunk);
}

.btn-secondary:active {
  background: var(--line);
}

.btn-quiet {
  min-height: var(--control-s);
  padding: 0;
  font-weight: var(--fw-medium);
  text-decoration: underline;
  text-decoration-color: var(--line-strong);
}

.btn-quiet:hover {
  text-decoration-color: currentColor;
}

.btn:disabled {
  border-color: var(--line);
  background: var(--sunk);
  color: var(--ink-3);
  cursor: default;
}
</style>
