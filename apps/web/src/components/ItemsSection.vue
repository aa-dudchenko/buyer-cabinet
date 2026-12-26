<script setup lang="ts">
import { Ban, Clock, CornerDownRight, Package, PackageCheck, Search, Truck } from '@lucide/vue';
import { computed, ref } from 'vue';
import { formatDay, formatIdRanges, formatRub, keepUnits, positions, typographDash } from '@bc/shared';
import { countItems } from '../domain/statusModel';
import type { ItemView, OrderSnapshot } from '../domain/types';

const props = defineProps<{ s: OrderSnapshot }>();

type Filter = 'all' | 'matched' | 'open' | 'excluded';

const counts = computed(() => countItems(props.s.items));
const openItems = computed(() => props.s.items.filter((i) => i.state === 'searching' || i.state === 'queued'));

const filters = computed(() => {
  const c = counts.value;
  const all: { id: Filter; label: string; count: number }[] = [
    { id: 'all', label: 'Все', count: c.total },
    { id: 'matched', label: 'Подобраны', count: c.matched },
    { id: 'open', label: c.queued ? 'Ожидают подбора' : 'В подборе', count: openItems.value.length },
    { id: 'excluded', label: 'Исключены', count: c.excluded },
  ];
  return all.filter((f) => f.id === 'all' || f.count > 0);
});

const filter = ref<Filter>('all');
// если после смены состояния выбранного фильтра больше нет — показываем всё
const activeFilter = computed<Filter>(() => (filters.value.some((f) => f.id === filter.value) ? filter.value : 'all'));
const visible = computed(() => props.s.items.filter((item) => matchesFilter(item, activeFilter.value)));

function matchesFilter(item: ItemView, f: Filter): boolean {
  switch (f) {
    case 'all':
      return true;
    case 'matched':
      return item.state === 'matched';
    case 'open':
      return item.state === 'searching' || item.state === 'queued';
    case 'excluded':
      return item.state === 'excluded';
  }
}

/** Пустая сумма объясняется словами: «0 ₽» у неподобранной позиции читался бы как «бесплатно». */
const SUM_PLACEHOLDER: Record<ItemView['state'], string> = {
  queued: '—',
  searching: 'не входит в итог',
  matched: '',
  excluded: 'не оплачивается',
};

const cancelled = computed(() => props.s.processing === 'cancelled');

const eta = (item: ItemView) => (item.offer?.shippingEta ? typographDash(item.offer.shippingEta) : 'Срок уточняется');
</script>

<template>
  <section class="card items-section" aria-labelledby="items-title">
    <header class="items-section__head">
      <div>
        <h2 id="items-title" class="section-title">Товары в заявке</h2>
        <p class="items-section__sub">
          Сначала — позиция из вашей заявки, под ней — подобранный товар поставщика. Названия могут отличаться: это одна и та же
          позиция.
        </p>
      </div>
      <div v-if="filters.length > 2" class="segmented" role="group" aria-label="Фильтр позиций">
        <button
          v-for="f in filters"
          :key="f.id"
          type="button"
          class="segmented__btn"
          :aria-pressed="activeFilter === f.id"
          @click="filter = f.id"
        >
          {{ f.label }} <span class="segmented__count">{{ f.count }}</span>
        </button>
      </div>
    </header>

    <table class="items">
      <caption class="visually-hidden">
        Позиции заявки № {{ s.number }}: {{ positions(counts.total) }}, подобрано {{ counts.matched }}
      </caption>
      <thead>
        <tr>
          <th scope="col" class="items__col-num">№</th>
          <th scope="col">Ваша позиция → товар поставщика</th>
          <th scope="col" class="items__col-right">Кол-во</th>
          <th scope="col" class="items__col-right">Цена за ед.</th>
          <th scope="col" class="items__col-right">Сумма</th>
          <th scope="col">Отгрузка</th>
        </tr>
      </thead>
      <tbody>
        <tr v-for="item in visible" :key="item.id" class="item" :class="`is-${item.state}`" :data-testid="`item-${item.id}`">
          <td class="item__num">
            <span class="item__num-badge" :aria-label="`Позиция ${item.id}`">{{ item.id }}</span>
          </td>

          <td class="item__product">
            <p class="item__request">
              <span class="item__request-label">Ваша позиция:</span>
              {{ ' ' }}
              <span class="item__request-name">{{ keepUnits(item.clientName) }}</span>
            </p>
            <p v-if="item.offer" class="item__offer">
              <CornerDownRight :size="16" class="item__offer-arrow" aria-hidden="true" />
              <span>
                <span class="visually-hidden">Подобран товар: </span>
                <span class="item__offer-name">{{ keepUnits(item.offer.supplierName) }}</span>
                <span v-if="item.offer.supplierSku" class="item__sku">арт. {{ item.offer.supplierSku }}</span>
              </span>
            </p>
            <p v-else-if="item.state === 'excluded'" class="item__state item__state--excluded">
              <Ban :size="15" aria-hidden="true" /> Исключена из заявки — поставщики не смогли её предложить
            </p>
            <p v-else-if="cancelled" class="item__state item__state--excluded">
              <Ban :size="15" aria-hidden="true" /> Подбор остановлен
            </p>
            <p v-else-if="item.state === 'queued'" class="item__state item__state--queued">
              <Clock :size="15" aria-hidden="true" /> В очереди на подбор
            </p>
            <p v-else class="item__state item__state--searching">
              <Search :size="15" aria-hidden="true" /> Ищем подходящий товар у поставщиков
            </p>
          </td>

          <td class="item__qty items__col-right num" data-label="Кол-во">{{ item.quantity }}&nbsp;{{ item.unit }}</td>

          <td class="item__price items__col-right" data-label="Цена">
            <span v-if="item.offer" class="num">{{ formatRub(item.offer.unitPriceKopecks) }}</span>
            <span v-else-if="item.state === 'searching' && !cancelled" class="item__na">
              <span aria-hidden="true">—</span>
              <span class="item__na-hint">после подбора</span>
            </span>
            <span v-else class="item__na">—</span>
          </td>

          <td class="item__sum items__col-right" data-label="Сумма">
            <span v-if="item.offer" class="num">{{ formatRub(item.offer.lineTotalKopecks) }}</span>
            <span v-else class="item__na">{{ SUM_PLACEHOLDER[item.state] }}</span>
          </td>

          <td class="item__eta" data-label="Отгрузка">
            <span v-if="!item.offer" class="item__na">{{ item.state === 'searching' && !cancelled ? 'Срок появится после подбора' : '—' }}</span>
            <span v-else-if="item.fulfillment === 'assembling'" class="eta">
              <Package :size="16" aria-hidden="true" />
              <span><b>Комплектуется</b><small>готовность: {{ eta(item) }}</small></span>
            </span>
            <span v-else-if="item.fulfillment === 'shipped'" class="eta eta--info">
              <Truck :size="16" aria-hidden="true" />
              <span><b>В пути</b><small v-if="s.dates.shippedAt">отгружено {{ formatDay(s.dates.shippedAt) }}</small></span>
            </span>
            <span v-else-if="item.fulfillment === 'delivered'" class="eta eta--success">
              <PackageCheck :size="16" aria-hidden="true" />
              <span><b>Получено</b><small v-if="s.dates.deliveredAt">{{ formatDay(s.dates.deliveredAt) }}</small></span>
            </span>
            <span v-else class="eta">
              <Truck :size="16" aria-hidden="true" />
              <span>{{ eta(item) }}</span>
            </span>
          </td>
        </tr>
      </tbody>
      <tfoot v-if="activeFilter === 'all'">
        <tr>
          <th scope="row" colspan="4">
            Итого по подобранным позициям
            <span class="items__foot-count"> · {{ counts.matched }} из {{ counts.total }}</span>
          </th>
          <td class="items__col-right num" data-testid="items-total">
            {{ counts.matched ? formatRub(counts.pricedKopecks) : '—' }}
          </td>
          <td />
        </tr>
      </tfoot>
    </table>

    <ul class="items-section__notes">
      <li v-if="openItems.length > 0 && !cancelled">
        {{ openItems.length === 1 ? 'Позиция' : 'Позиции' }} {{ formatIdRanges(openItems.map((i) => i.id)) }}
        {{ openItems.length === 1 ? 'ещё не подобрана и не входит' : 'ещё не подобраны и не входят' }} в итог. Цена появится после
        подбора — итог заявки может измениться.
      </li>
      <li v-if="counts.excluded > 0">Исключённые позиции не входят в итог и не оплачиваются.</li>
      <li>Учебная сумма: отдельное начисление НДС не предусмотрено.</li>
    </ul>
  </section>
</template>

<style scoped>
.items-section {
  margin-top: var(--gutter);
  overflow: hidden;
}

.items-section__head {
  display: flex;
  align-items: flex-end;
  justify-content: space-between;
  gap: 16px 24px;
  flex-wrap: wrap;
  padding: 22px 24px 16px;
}

.items-section__sub {
  margin-top: 4px;
  font-size: 14px;
  color: var(--text-2);
  max-width: 62ch;
}

.segmented {
  display: inline-flex;
  padding: 3px;
  gap: 2px;
  border-radius: 10px;
  background: var(--neutral-soft);
  border: 1px solid var(--border);
  max-width: 100%;
  overflow-x: auto;
}

.segmented__btn {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  padding: 6px 12px;
  border: 0;
  border-radius: 8px;
  background: transparent;
  font-size: 14px;
  font-weight: 550;
  color: var(--text-2);
  cursor: pointer;
  white-space: nowrap;
}

.segmented__btn[aria-pressed='true'] {
  background: var(--surface);
  color: var(--text);
  box-shadow: 0 1px 2px rgba(16, 24, 40, 0.1);
}

.segmented__count {
  font-size: 12px;
  font-weight: 700;
  color: var(--text-3);
  font-variant-numeric: tabular-nums;
}

/* ───────────── Таблица ───────────── */

.items {
  width: 100%;
  border-collapse: collapse;
  font-size: 14.5px;
}

.items th,
.items td {
  padding: 14px 12px;
  text-align: left;
  vertical-align: top;
}

.items thead th {
  padding-top: 10px;
  padding-bottom: 10px;
  font-size: 12px;
  font-weight: 600;
  color: var(--text-3);
  text-transform: uppercase;
  letter-spacing: 0.04em;
  background: var(--surface-2);
  border-top: 1px solid var(--border);
  border-bottom: 1px solid var(--border);
  white-space: nowrap;
}

.items th:first-child,
.items td:first-child {
  padding-left: 24px;
}

.items th:last-child,
.items td:last-child {
  padding-right: 24px;
}

.items__col-num {
  width: 56px;
}

.items__col-right {
  text-align: right !important;
}

.items tbody tr + tr td {
  border-top: 1px solid var(--border);
}

.item__num-badge {
  display: inline-grid;
  place-items: center;
  min-width: 26px;
  height: 26px;
  padding: 0 6px;
  border-radius: 8px;
  background: var(--neutral-soft);
  color: var(--text-2);
  font-size: 13px;
  font-weight: 700;
  font-variant-numeric: tabular-nums;
}

.is-matched .item__num-badge {
  background: var(--success-soft);
  color: var(--success-text);
}

.item__product {
  min-width: 280px;
}

.item__request {
  color: var(--text-2);
}

.item__request-label {
  font-size: 13px;
  color: var(--text-3);
}

.item__request-name {
  color: var(--text-2);
}

.item__offer {
  display: flex;
  gap: 6px;
  margin-top: 6px;
  line-height: 1.4;
}

.item__offer-arrow {
  flex: none;
  margin-top: 1px;
  color: var(--success);
}

.item__offer-name {
  font-weight: 600;
  color: var(--text);
  overflow-wrap: anywhere;
}

.item__sku {
  display: inline-block;
  margin-left: 8px;
  padding: 0 6px;
  border-radius: 6px;
  background: var(--neutral-soft);
  color: var(--text-3);
  font-size: 12px;
  font-weight: 550;
  white-space: nowrap;
  vertical-align: 1px;
}

.item__state {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  margin-top: 8px;
  padding: 5px 10px;
  border-radius: 8px;
  font-size: 13.5px;
  font-weight: 600;
}

.item__state--searching {
  background: var(--info-soft);
  color: var(--info-text);
  border: 1px dashed #9db8f8;
}

.item__state--queued {
  background: var(--neutral-soft);
  color: var(--text-2);
  border: 1px dashed var(--border-strong);
}

.item__state--excluded {
  background: var(--neutral-soft);
  color: var(--text-2);
}

/* строка без предложения — штриховка, чтобы пустые ячейки не выглядели как «0» или ошибка */
.item.is-searching td {
  background: repeating-linear-gradient(-45deg, #fafbfd 0 10px, #f5f7fb 10px 20px);
}

.item.is-excluded .item__request-name {
  text-decoration: line-through;
  text-decoration-color: var(--border-strong);
}

.item__qty,
.item__price {
  white-space: nowrap;
}

.item__sum .num {
  font-weight: 650;
}

.item__na {
  display: inline-grid;
  justify-items: end;
  color: var(--text-3);
  font-size: 13px;
  line-height: 1.35;
}

.item__eta .item__na {
  justify-items: start;
}

.item__na-hint {
  font-size: 12px;
}

.item__eta {
  min-width: 150px;
  max-width: 200px;
}

.eta {
  display: inline-flex;
  gap: 8px;
  font-size: 13.5px;
  color: var(--text-2);
  line-height: 1.35;
}

.eta svg {
  flex: none;
  margin-top: 1px;
  color: var(--text-3);
}

.eta b {
  display: block;
  color: var(--text);
  font-weight: 600;
}

.eta small {
  display: block;
  font-size: 12.5px;
  color: var(--text-3);
}

.eta--info svg {
  color: var(--info);
}

.eta--success svg {
  color: var(--success);
}

.items tfoot th,
.items tfoot td {
  padding-top: 16px;
  padding-bottom: 16px;
  border-top: 2px solid var(--border);
  background: var(--surface-2);
  font-size: 15px;
  font-weight: 700;
}

.items tfoot td.num {
  font-size: 18px;
}

.items__foot-count {
  font-weight: 500;
  color: var(--text-3);
}

.items-section__notes {
  margin: 0;
  padding: 14px 24px 18px 40px;
  display: grid;
  gap: 4px;
  font-size: 13px;
  color: var(--text-3);
  border-top: 1px solid var(--border);
}

/* ───────────── Карточки на телефоне ───────────── */

@media (max-width: 760px) {
  .items-section__head {
    padding: 18px 18px 14px;
  }

  .segmented {
    width: 100%;
  }

  .segmented__btn {
    flex: 1;
    justify-content: center;
  }

  .items thead {
    display: none;
  }

  .items,
  .items tbody,
  .items tfoot {
    display: block;
  }

  .items tbody {
    border-top: 1px solid var(--border);
  }

  /* номер — узкая колонка; количество растягиваем под неё, чтобы цифры шли в три равные колонки */
  .items tbody tr {
    display: grid;
    grid-template-columns: 34px 1fr 1fr 1fr;
    grid-template-areas:
      'num product product product'
      'qty qty price sum'
      'eta eta eta eta';
    column-gap: 12px;
    padding: 16px 18px;
  }

  .items tbody tr + tr {
    border-top: 1px solid var(--border);
  }

  .items tbody tr + tr td {
    border-top: 0;
  }

  .items tbody td {
    padding: 0 !important;
    background: none !important;
  }

  .item.is-searching {
    background: repeating-linear-gradient(-45deg, #fafbfd 0 10px, #f5f7fb 10px 20px);
  }

  .item__num {
    grid-area: num;
  }

  .item__product {
    grid-area: product;
    min-width: 0;
  }

  .item__qty,
  .item__price,
  .item__sum {
    margin-top: 12px;
    display: grid;
    gap: 2px;
    align-content: start;
    text-align: left !important;
  }

  .item__qty {
    grid-area: qty;
  }

  .item__price {
    grid-area: price;
  }

  .item__sum {
    grid-area: sum;
    text-align: right !important;
    justify-items: end;
  }

  .item__qty::before,
  .item__price::before,
  .item__sum::before {
    content: attr(data-label);
    font-size: 11.5px;
    font-weight: 600;
    text-transform: uppercase;
    letter-spacing: 0.04em;
    color: var(--text-3);
  }

  .item__na {
    justify-items: start;
  }

  .item__sum .item__na {
    justify-items: end;
    text-align: right;
  }

  .item__eta {
    grid-area: eta;
    max-width: none;
    margin-top: 12px;
    padding-top: 10px !important;
    border-top: 1px dashed var(--border) !important;
  }

  .items tfoot tr {
    display: flex;
    justify-content: space-between;
    align-items: baseline;
    gap: 12px;
    padding: 16px 18px;
    background: var(--surface-2);
    border-top: 2px solid var(--border);
  }

  .items tfoot th,
  .items tfoot td {
    padding: 0 !important;
    border: 0;
    background: none;
  }

  .items tfoot td:empty {
    display: none;
  }

  .items-section__notes {
    padding: 12px 18px 16px 34px;
  }
}
</style>
