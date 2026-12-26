<script setup lang="ts">
import { formatDay, formatRub, keepUnits, typographDash } from '@bc/shared';
import { computed } from 'vue';
import type { ItemView, OrderSnapshot } from '../domain/types';

/** Строка сверки: что просил покупатель — что предлагает поставщик. */
const props = defineProps<{ item: ItemView; dates: OrderSnapshot['dates']; cancelled: boolean }>();

const AFTER_PAYMENT = ' после оплаты';
const eta = computed(() => typographDash(props.item.offer?.shippingEta ?? ''));
const etaShort = computed(() => eta.value.replace(AFTER_PAYMENT, ''));

/** После оплаты вместо срока — где сейчас товар. */
const progress = computed(() => {
  const { shippedAt, deliveredAt } = props.dates;
  switch (props.item.fulfillment) {
    case 'assembling':
      return 'Комплектуется, ';
    case 'shipped':
      return shippedAt ? `В пути с ${formatDay(shippedAt)}` : 'В пути';
    case 'delivered':
      return deliveredAt ? `Получено ${formatDay(deliveredAt)}` : 'Получено';
    case 'none':
      return '';
  }
});

/** Пустая сумма объясняется словами: «0 ₽» у неподобранной позиции читался бы как «бесплатно». */
const gap = computed(() => {
  if (props.cancelled) return { offer: 'Подбор остановлен', price: '—', sum: '—', eta: '' };
  switch (props.item.state) {
    case 'queued':
      return { offer: 'В очереди на подбор', price: '—', sum: '—', eta: '' };
    case 'excluded':
      return { offer: 'Исключена: поставщики не смогли её предложить', price: '—', sum: 'не оплачивается', eta: '' };
    default:
      return { offer: 'Ищем подходящий товар у поставщиков', price: 'после подбора', sum: 'не входит в итог', eta: 'после подбора' };
  }
});
</script>

<template>
  <tr class="item" :class="`is-${item.state}`" role="row" :data-testid="`item-${item.id}`">
    <td class="item__num num" role="cell">{{ item.id }}</td>

    <th class="item__request" scope="row" role="rowheader">
      <span class="item__prefix">Вы просили: </span>
      <span class="item__request-name">{{ keepUnits(item.clientName) }}</span>
    </th>

    <td class="item__offer" role="cell">
      <template v-if="item.offer">
        <span class="visually-hidden">Предлагаем: </span>
        <span class="item__offer-name">{{ keepUnits(item.offer.supplierName) }}</span>
        {{ ' ' }}
        <span v-if="item.offer.supplierSku" class="item__sku">арт. {{ item.offer.supplierSku }}</span>
      </template>
      <span v-else class="item__gap">{{ gap.offer }}</span>
    </td>

    <td class="item__qty num" role="cell">{{ item.quantity }}&nbsp;{{ item.unit }}</td>

    <td class="item__price" role="cell">
      <span v-if="item.offer" class="num"><span class="item__times" aria-hidden="true">× </span>{{ formatRub(item.offer.unitPriceKopecks) }}</span>
      <span v-else class="item__gap">{{ gap.price }}</span>
    </td>

    <td class="item__sum" role="cell">
      <span v-if="item.offer" class="num">{{ formatRub(item.offer.lineTotalKopecks) }}</span>
      <span v-else class="item__gap">{{ gap.sum }}</span>
    </td>

    <td class="item__eta" role="cell">
      <template v-if="!item.offer">
        <span v-if="gap.eta" class="item__gap">{{ gap.eta }}</span>
      </template>
      <template v-else-if="progress">
        {{ progress }}<span v-if="item.fulfillment === 'assembling'" class="item__term">{{ etaShort || 'срок уточняется' }}</span>
      </template>
      <template v-else-if="eta">
        <span class="item__prefix">Отгрузка: </span>{{ etaShort
        }}<span v-if="eta !== etaShort" class="item__suffix">{{ AFTER_PAYMENT }}</span>
      </template>
      <template v-else>Срок уточняется</template>
    </td>
  </tr>
</template>

<style scoped>
.item {
  border-top: 1px solid var(--line);
}

.item td,
.item th {
  padding: 0;
}

.item__num,
.item__sku,
.item__gap {
  color: var(--ink-3);
}

.item__request {
  font-weight: inherit;
  text-align: left;
  color: var(--ink-2);
  overflow-wrap: anywhere;
}

.item__offer-name {
  font-weight: var(--fw-medium);
  overflow-wrap: anywhere;
}

.item__sku {
  font-size: var(--fs-s);
  white-space: nowrap;
}

.item__term {
  white-space: nowrap;
}

.item__sum {
  text-align: right;
}

.item__sum .num {
  font-weight: var(--fw-bold);
}

.is-excluded .item__request-name {
  text-decoration: line-through;
}

/* ───────────── До 1040: строка складывается, таблица не шире экрана ───────────── */

@container (width < 65rem) {
  .item {
    display: grid;
    grid-template-columns: 1.5rem auto 1fr auto;
    grid-template-areas:
      'num request request request'
      'num offer offer offer'
      'num qty price sum'
      'num eta eta eta';
    column-gap: var(--sp-1);
    row-gap: 2px;
    padding: var(--sp-3) 0;
  }

  .item__num {
    grid-area: num;
  }

  .item__request {
    grid-area: request;
    font-size: var(--fs-s);
  }

  .item__prefix {
    color: var(--ink-3);
  }

  .item__offer {
    grid-area: offer;
  }

  .item__qty {
    grid-area: qty;
  }

  .item__price {
    grid-area: price;
  }

  .item__sum {
    grid-area: sum;
  }

  .item__eta {
    grid-area: eta;
    font-size: var(--fs-s);
    color: var(--ink-2);
  }

  .item__price .item__gap,
  .item.is-searching .item__eta {
    display: none;
  }
}

/* крупный текст на узком экране: номер больше не занимает отдельную колонку, сумма — своя строка */
@container (width < 20rem) {
  .item {
    grid-template-columns: auto 1fr;
    grid-template-areas:
      'num num'
      'request request'
      'offer offer'
      'qty price'
      'sum sum'
      'eta eta';
  }

  .item__sum {
    text-align: left;
  }

  .item__sku,
  .item__term {
    white-space: normal;
  }
}

@container (width >= 45rem) and (width < 65rem) {
  .item {
    grid-template-columns: 1.5rem 1fr 4.5rem 7rem 9rem;
    grid-template-areas:
      'num request qty price sum'
      'num offer qty price sum'
      'num eta qty price sum';
    column-gap: var(--sp-3);
  }

  .item__qty,
  .item__price {
    text-align: right;
  }
}

/* ───────────── От 1040: таблица ───────────── */

@container (width >= 65rem) {
  .item td,
  .item th {
    padding: var(--sp-3) var(--sp-5) var(--sp-3) 0;
    vertical-align: top;
  }

  .item td:last-child {
    padding-right: 0;
  }

  .item__prefix,
  .item__suffix,
  .item__times {
    display: none;
  }

  .item__sku {
    display: block;
  }

  .item__qty,
  .item__price {
    text-align: right;
  }

  .item__price .num,
  .item__sum .num {
    white-space: nowrap;
  }

  /* подсветка выходит за край таблицы, чтобы текст не прилипал к её границе */
  .item {
    transition:
      background-color var(--transition),
      box-shadow var(--transition);
  }

  .item:hover {
    background: var(--sunk);
    box-shadow:
      -12px 0 var(--sunk),
      12px 0 var(--sunk);
  }
}
</style>
