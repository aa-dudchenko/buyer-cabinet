<script setup lang="ts">
import { formatIdRanges, formatRub } from '@bc/shared';
import { computed, ref } from 'vue';
import { countItems } from '../domain/statusModel';
import type { ItemView, OrderSnapshot } from '../domain/types';
import ItemRow from './ItemRow.vue';
import FilterTabs from './ui/FilterTabs.vue';

const props = defineProps<{ s: OrderSnapshot }>();

type Filter = 'all' | 'matched' | 'open' | 'excluded';

const isOpen = (i: ItemView) => i.state === 'searching' || i.state === 'queued';
const MATCHES: Record<Filter, (i: ItemView) => boolean> = {
  all: () => true,
  matched: (i) => i.state === 'matched',
  open: isOpen,
  excluded: (i) => i.state === 'excluded',
};

const counts = computed(() => countItems(props.s.items));
const cancelled = computed(() => props.s.processing === 'cancelled');
const openIds = computed(() => props.s.items.filter(isOpen).map((i) => i.id));

const filters = computed(() => {
  const c = counts.value;
  const all: { id: Filter; label: string; count: number }[] = [
    { id: 'all', label: 'Все', count: c.total },
    { id: 'matched', label: 'Подобраны', count: c.matched },
    { id: 'open', label: cancelled.value ? 'Не подобраны' : 'В подборе', count: openIds.value.length },
    { id: 'excluded', label: 'Исключены', count: c.excluded },
  ];
  return all.filter((f) => f.id === 'all' || f.count > 0);
});

const filter = ref<Filter>('all');
// если после смены состояния выбранного фильтра больше нет — показываем всё
const activeFilter = computed<Filter>(() => (filters.value.some((f) => f.id === filter.value) ? filter.value : 'all'));
const visible = computed(() => props.s.items.filter(MATCHES[activeFilter.value]));

const etaTitle = computed(() => (props.s.payment === 'paid' ? 'Отгрузка' : 'Отгрузка после оплаты'));
</script>

<template>
  <section class="items-section" aria-labelledby="items-title">
    <header class="items-section__head">
      <div>
        <h2 id="items-title" class="section-title">Товары в заявке</h2>
        <p class="items-section__sub">Поставщик может называть товар иначе. В одной строке — одна и та же позиция.</p>
      </div>
      <FilterTabs v-if="filters.length > 2" :model-value="activeFilter" :tabs="filters" label="Показать позиции" @update:model-value="filter = $event" />
    </header>

    <!-- role: на узком экране строки становятся grid, и браузер перестал бы считать их таблицей -->
    <table class="items" role="table" aria-labelledby="items-title">
      <thead role="rowgroup">
        <tr role="row">
          <th scope="col" role="columnheader">№</th>
          <th scope="col" role="columnheader">Вы просили</th>
          <th scope="col" role="columnheader">Предлагаем</th>
          <th scope="col" role="columnheader" class="is-right">Кол-во</th>
          <th scope="col" role="columnheader" class="is-right">Цена</th>
          <th scope="col" role="columnheader" class="is-right">Сумма</th>
          <th scope="col" role="columnheader">{{ etaTitle }}</th>
        </tr>
      </thead>
      <tbody role="rowgroup">
        <ItemRow v-for="item in visible" :key="item.id" :item="item" :dates="s.dates" :cancelled="cancelled" />
      </tbody>
      <tfoot v-if="activeFilter === 'all' && counts.matched > 0" role="rowgroup">
        <tr role="row">
          <th scope="row" role="rowheader" colspan="4">
            {{ cancelled ? 'Было подобрано, не к оплате' : 'Итого по подобранным позициям' }}
            <span class="items__foot-count">{{ counts.matched }} из {{ counts.total }}</span>
          </th>
          <td role="cell" colspan="2" class="items__total num" :class="{ 'is-void': cancelled }" data-testid="items-total">
            {{ formatRub(counts.pricedKopecks) }}
          </td>
          <td role="cell" />
        </tr>
      </tfoot>
    </table>

    <p v-if="openIds.length > 0 && !cancelled" class="items-section__note">
      {{ openIds.length === 1 ? 'Позиция' : 'Позиции' }} {{ formatIdRanges(openIds) }}
      {{ openIds.length === 1 ? 'ещё не подобрана и не входит' : 'ещё не подобраны и не входят' }} в итог. Цена появится после
      подбора, и сумма заявки может вырасти.
    </p>
    <p class="small">Учебная сумма, НДС отдельно не начисляется.</p>
  </section>
</template>

<style scoped>
.items-section {
  margin-top: var(--sp-6);
  padding-top: var(--sp-4);
  border-top: 2px solid var(--rule);
}

.items-section__head {
  display: flex;
  flex-wrap: wrap;
  align-items: end;
  justify-content: space-between;
  gap: var(--sp-2) var(--sp-6);
  margin-bottom: var(--sp-3);
}

.items-section__sub {
  color: var(--ink-2);
}

.items-section__note {
  max-width: 80ch;
  margin: var(--sp-2) 0;
  color: var(--ink-2);
}

/* ───────────── Таблица ───────────── */

.items {
  width: 100%;
  border-collapse: collapse;
}

.items th {
  padding: 0;
  text-align: left;
}

.items__foot-count {
  white-space: nowrap;
  margin-left: var(--sp-1);
  font-weight: 400;
  color: var(--ink-3);
}

.items__total {
  padding: 0;
  font-size: var(--fs-l);
  font-weight: var(--fw-bold);
  text-align: right;
}

.items__total.is-void {
  font-weight: 400;
  color: var(--ink-3);
}

.items tfoot tr {
  border-top: 1px solid var(--rule);
}

@container (width < 65rem) {
  .items thead {
    position: absolute;
    width: 1px;
    height: 1px;
    overflow: hidden;
    clip-path: inset(50%);
  }

  .items,
  .items tbody,
  .items tfoot {
    display: block;
  }

  .items tfoot tr {
    display: flex;
    flex-wrap: wrap;
    align-items: baseline;
    justify-content: space-between;
    gap: var(--sp-1) var(--sp-3);
    padding: var(--sp-3) 0;
  }

  .items tfoot th {
    flex: 1 1 10rem;
  }

  .items tfoot td:empty {
    display: none;
  }
}

@container (width >= 65rem) {
  /* ширины заданы, чтобы колонки не прыгали при смене состояния */
  .items {
    table-layout: fixed;
  }

  .items th:nth-child(1) {
    width: 2.5rem;
  }

  .items th:nth-child(2) {
    width: 24%;
  }

  .items th:nth-child(4) {
    width: 5.25rem;
  }

  .items th:nth-child(5) {
    width: 8.5rem;
  }

  .items th:nth-child(6) {
    width: 9.25rem;
  }

  .items th {
    padding: var(--sp-2) var(--sp-5) var(--sp-2) 0;
  }

  .items thead th {
    font-size: var(--fs-s);
    font-weight: var(--fw-medium);
    color: var(--ink-3);
    vertical-align: bottom;
  }

  .items thead th:last-child {
    width: 10.625rem;
    padding-right: 0;
  }

  .items .is-right {
    text-align: right;
  }

  .items__total,
  .items tfoot th {
    padding: var(--sp-3) var(--sp-5) var(--sp-3) 0;
  }
}
</style>
