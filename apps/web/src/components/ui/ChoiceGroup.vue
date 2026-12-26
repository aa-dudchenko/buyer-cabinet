<script setup lang="ts" generic="Value extends string">
import { useId } from 'vue';

/** Выбор одного варианта из нескольких: обычные radio, поэтому стрелки и скринридер работают сами. */
defineProps<{ legend: string; options: readonly { value: Value; label: string }[] }>();
const model = defineModel<Value>({ required: true });
const name = useId();
</script>

<template>
  <fieldset class="choice">
    <legend>{{ legend }}</legend>
    <div class="choice__options">
      <label v-for="o in options" :key="o.value"><input v-model="model" type="radio" :name="name" :value="o.value" /> {{ o.label }}</label>
    </div>
  </fieldset>
</template>

<style scoped>
.choice {
  min-width: 0;
  margin: 0;
  padding: 0;
  border: 0;
}

legend {
  padding: 0;
  font-weight: var(--fw-bold);
}

.choice__options {
  display: flex;
  flex-wrap: wrap;
  column-gap: var(--sp-5);
}

label {
  display: flex;
  align-items: center;
  gap: var(--sp-2);
  min-height: var(--control-s);
  cursor: pointer;
}

input {
  flex: none;
  width: 1.125em;
  height: 1.125em;
  margin: 0;
  accent-color: var(--ink);
}
</style>
