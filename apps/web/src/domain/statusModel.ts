import { formatDay, formatIdRanges, formatRub, plural, positions, sumKopecks, typographDash } from '@bc/shared';
import type { ItemView, OrderSnapshot, PaymentStatus, ProcessingStatus, Tone } from './types';

/* ─────────────────────────── Подписи статусов ─────────────────────────── */

export const PROCESSING_BADGE: Record<ProcessingStatus, { label: string; tone: Tone }> = {
  received: { label: 'Принята', tone: 'neutral' },
  matching: { label: 'Подбор товаров', tone: 'info' },
  awaiting_decision: { label: 'Нужен ваш ответ', tone: 'warning' },
  invoiced: { label: 'Счёт выставлен', tone: 'info' },
  assembling: { label: 'Комплектуется', tone: 'info' },
  shipped: { label: 'В доставке', tone: 'info' },
  completed: { label: 'Выполнена', tone: 'success' },
  cancelled: { label: 'Отменена', tone: 'danger' },
};

export const PAYMENT_BADGE: Record<PaymentStatus, { label: string; tone: Tone }> = {
  not_invoiced: { label: 'Счёт ещё не выставлен', tone: 'neutral' },
  awaiting_payment: { label: 'Ожидает оплаты', tone: 'warning' },
  verifying: { label: 'Проверяем оплату', tone: 'info' },
  paid: { label: 'Оплачено', tone: 'success' },
};

/** У отменённой заявки «счёт ещё не выставлен» обещал бы лишнее. */
export const paymentBadge = (s: OrderSnapshot): { label: string; tone: Tone } =>
  s.processing === 'cancelled' ? { label: 'Не требуется', tone: 'neutral' } : PAYMENT_BADGE[s.payment];

/* ──────────────────────── Этапы обработки (степпер) ──────────────────────── */

export interface Stage {
  id: 'received' | 'matching' | 'invoice' | 'assembling' | 'shipping' | 'completed';
  label: string;
  description: string;
}

export const STAGES: readonly Stage[] = [
  { id: 'received', label: 'Заявка принята', description: 'Регистрируем заявку и передаём менеджеру.' },
  { id: 'matching', label: 'Подбор товаров', description: 'Подбираем товары поставщиков под ваши позиции, уточняем цены и сроки.' },
  { id: 'invoice', label: 'Счёт', description: 'Предложение готово, выставляем счёт. Дальше — ваша оплата.' },
  { id: 'assembling', label: 'Комплектация', description: 'Начинается после зачисления оплаты: поставщик собирает заказ.' },
  { id: 'shipping', label: 'Доставка', description: 'Передаём заказ перевозчику и присылаем трек-номер.' },
  { id: 'completed', label: 'Получено', description: 'Заказ у вас — заявка закрыта.' },
];

/** Индекс текущего этапа. Для «Выполнена» — за последним этапом (всё пройдено). */
export function currentStageIndex(status: ProcessingStatus): number {
  switch (status) {
    case 'received':
      return 0;
    case 'matching':
    case 'awaiting_decision':
      return 1;
    case 'invoiced':
      return 2;
    case 'assembling':
      return 3;
    case 'shipped':
      return 4;
    case 'completed':
      return STAGES.length;
    case 'cancelled':
      return -1;
  }
}

export type StageState = 'done' | 'current' | 'attention' | 'upcoming';

export interface StageView extends Stage {
  state: StageState;
  note?: string;
}

export function buildStages(s: OrderSnapshot): StageView[] {
  const current = currentStageIndex(s.processing);
  const counts = countItems(s.items);
  return STAGES.map((stage, index) => {
    let state: StageState = index < current ? 'done' : index === current ? 'current' : 'upcoming';
    if (index === current && s.processing === 'awaiting_decision') state = 'attention';
    if (index === current && s.processing === 'invoiced' && s.payment === 'awaiting_payment') state = 'attention';

    let note: string | undefined;
    if (stage.id === 'matching' && index <= current) note = `${counts.matched} из ${counts.total}`;
    if (stage.id === 'matching' && s.processing === 'awaiting_decision') note = 'ждём ваш ответ';
    if (stage.id === 'invoice' && index === current) note = s.payment === 'verifying' ? 'проверяем оплату' : 'ждём оплату';
    if (stage.id === 'invoice' && index < current) note = 'оплачено';
    if (stage.id === 'assembling' && index > current) note = 'после оплаты';
    if (stage.id === 'shipping' && s.dates.shippedAt) note = formatDay(s.dates.shippedAt);
    if (stage.id === 'completed' && s.dates.deliveredAt) note = formatDay(s.dates.deliveredAt);
    return { ...stage, state, note };
  });
}

/* ──────────────────────────── Подсчёты по строкам ──────────────────────────── */

export function countItems(items: readonly ItemView[]) {
  const matched = items.filter((i) => i.state === 'matched');
  return {
    total: items.length,
    matched: matched.length,
    searching: items.filter((i) => i.state === 'searching').length,
    queued: items.filter((i) => i.state === 'queued').length,
    excluded: items.filter((i) => i.state === 'excluded').length,
    /** Сумма только по строкам с ценой — неоценённые не превращаются в 0 ₽. */
    pricedKopecks: sumKopecks(matched.map((i) => i.offer!.lineTotalKopecks)),
  };
}

/* ───────────────────────── Тексты «что происходит» ───────────────────────── */

export type StatusAction = 'none' | 'decision' | 'change_decision' | 'pay';

export interface StatusCopy {
  title: string;
  text: string;
  /** Что требуется от покупателя — показываем всегда, даже «ничего». */
  yourPart: string;
  action: StatusAction;
  next?: string;
}

/** Слово по числу: одна позиция — первое, несколько — второе. */
const oneOrMany = (n: number, one: string, many: string) => (n === 1 ? one : many);
const quoted = (items: readonly ItemView[]) => items.map((i) => `«${i.clientName}»`).join(', ');

const excludedText = (items: readonly ItemView[]) =>
  `${oneOrMany(items.length, 'Позиция', 'Позиции')} ${quoted(items)} ${oneOrMany(items.length, 'исключена', 'исключены')} из заявки`;

export function describeStatus(s: OrderSnapshot): StatusCopy {
  const c = countItems(s.items);
  const searching = s.items.filter((i) => i.state === 'searching');
  const excluded = s.items.filter((i) => i.state === 'excluded');
  const nothingNeeded = 'От вас ничего не требуется.';

  switch (s.processing) {
    case 'received':
      return {
        title: 'Заявка принята — скоро начнём подбор',
        text: `Мы получили заявку на ${positions(c.total)} и передали её менеджеру. Он подберёт товары у поставщиков, уточнит цены и сроки отгрузки.`,
        yourPart: nothingNeeded,
        action: 'none',
        next: 'Подбор обычно занимает до одного рабочего дня. Подобранные товары будут появляться в списке по мере готовности.',
      };

    case 'matching':
      if (searching.length === 0) {
        return {
          title: 'Подбор завершён — готовим счёт',
          text: `Подобрали ${positions(c.matched)} на ${formatRub(c.pricedKopecks)}.${excluded.length ? ` ${excludedText(excluded)}.` : ''}`,
          yourPart: nothingNeeded,
          action: 'none',
          next: 'Менеджер проверит предложение и выставит счёт — он появится на этой странице.',
        };
      }
      if (s.decision === 'wait_all') {
        return {
          title: 'Ищем оставшиеся товары',
          text: `Готово ${c.matched} из ${c.total} позиций. ${capitalize(quoted(searching))} ещё ищем у поставщиков.`,
          yourPart: 'Вы решили дождаться всех позиций. Если планы изменились, счёт на подобранные товары можно получить сразу.',
          action: 'change_decision',
          next: 'Когда подбор завершится, выставим один счёт на всю заявку.',
        };
      }
      return {
        title: 'Подбираем товары у поставщиков',
        text: `Готово ${c.matched} из ${c.total} позиций. Подобранные товары и цены уже видны в списке — это предварительное предложение, оно ещё может уточниться.`,
        yourPart: nothingNeeded,
        action: 'none',
        next: 'Когда подбор завершится, выставим счёт — он появится на этой странице.',
      };

    case 'awaiting_decision':
      return {
        title: 'Нужен ваш ответ, чтобы продолжить',
        text: `Мы подобрали ${c.matched} из ${c.total} позиций на ${formatRub(c.pricedKopecks)}. ${capitalize(quoted(searching))} пока ищем у поставщиков — это может занять время.`,
        yourPart: `Выставить счёт на ${positions(c.matched)} сейчас, не дожидаясь остальных?`,
        action: 'decision',
        next: 'Если да — подобранные товары отгрузим сразу после оплаты, а на оставшиеся позиции выставим отдельный счёт. Если нет — выставим один счёт на всю заявку после подбора.',
      };

    case 'invoiced': {
      const inv = s.invoice!;
      const rest = searching.length ? ` ${capitalize(quoted(searching))} ещё ищем.` : '';
      if (s.payment === 'verifying') {
        return {
          title: 'Проверяем поступление оплаты',
          text: `Спасибо, что сообщили об оплате счёта ${inv.number}. Банковский перевод обычно зачисляется в течение одного рабочего дня.`,
          yourPart: 'От вас ничего не требуется. Если платёж не найдём, сообщим здесь же.',
          action: 'none',
          next: 'Как только деньги поступят, поставщик начнёт комплектацию заказа.',
        };
      }
      if (s.paymentNotFound) {
        return {
          title: 'Платёж пока не нашли',
          text: `Оплата по счёту ${inv.number} на ${formatRub(inv.amountKopecks)} не поступила. Счёт действует.${rest}`,
          yourPart: 'Проверьте, ушёл ли платёж и верно ли указан номер счёта. Когда оплатите, сообщите ещё раз.',
          action: 'pay',
          next: 'Если деньги списали, а платежа мы не видим, напишите менеджеру.',
        };
      }
      return {
        title: 'Счёт выставлен — можно оплачивать',
        text: `Подобрали ${c.matched} из ${c.total} позиций и выставили счёт ${inv.number} на ${formatRub(inv.amountKopecks)}.${rest}`,
        yourPart: 'Оплатите счёт и сообщите об оплате — так мы быстрее найдём платёж.',
        action: 'pay',
        next: 'После зачисления оплаты поставщик начнёт комплектацию. Срок отгрузки каждой позиции указан в списке товаров.',
      };
    }

    case 'assembling':
      return {
        title: 'Оплата получена — комплектуем заказ',
        text: `${etaSummary(s.items)}${searching.length ? ` ${capitalize(quoted(searching))} продолжаем искать: если найдём, отгрузим отдельно.` : ''}`,
        yourPart: nothingNeeded,
        action: 'none',
        next: 'Сообщим, когда передадим заказ в доставку, и пришлём трек-номер.',
      };

    case 'shipped':
      return {
        title: 'Заказ в пути',
        text: `${capitalize(positions(c.matched))} ${oneOrMany(c.matched, 'передана', 'переданы')} в доставку ${formatDay(s.dates.shippedAt!)}. Трек-номер: ${s.trackingNumber}.`,
        yourPart: 'При получении проверьте количество и целостность упаковки.',
        action: 'none',
        next: searching.length
          ? `${capitalize(quoted(searching))} ещё ищем: если найдём, выставим отдельный счёт, если нет — исключим из заявки. До этого заявка останется открытой.`
          : 'После получения заявка будет закрыта.',
      };

    case 'completed':
      return {
        title: 'Заказ выполнен',
        text: `${capitalize(positions(c.matched))} ${oneOrMany(c.matched, 'получена', 'получены')} ${formatDay(s.dates.deliveredAt!)}.${excluded.length ? ` ${excludedText(excluded)}: поставщики не смогли ${oneOrMany(excluded.length, 'её', 'их')} предложить.` : ''}`,
        yourPart: 'Если с поставкой что-то не так, напишите менеджеру.',
        action: 'none',
      };

    case 'cancelled':
      return {
        title: 'Заявка отменена',
        text: s.dates.invoicedAt ? 'Работа по заявке остановлена, выставленный счёт отозван — оплачивать его не нужно.' : 'Работа по заявке остановлена.',
        yourPart: nothingNeeded,
        action: 'none',
      };
  }
}

/** «Позиции 1–7 будут готовы к отгрузке через 2–3 рабочих дня после оплаты, 8–9 — через 5–7 …». */
export function etaSummary(items: readonly ItemView[]): string {
  const groups = new Map<string, number[]>();
  for (const item of items) {
    if (item.state !== 'matched' || !item.offer?.shippingEta) continue;
    const key = typographDash(item.offer.shippingEta);
    groups.set(key, [...(groups.get(key) ?? []), item.id]);
  }
  const parts = [...groups.entries()].map(([eta, ids]) => {
    const label = ids.length === 1 ? `позиция ${ids[0]}` : `позиции ${formatIdRanges(ids)}`;
    return `${label} — ${eta}`;
  });
  if (!parts.length) return 'Поставщик собирает заказ.';
  return `Поставщик собирает заказ. Готовность к отгрузке: ${parts.join('; ')}.`;
}

/* ─────────────────────────────── Итог ─────────────────────────────── */

export interface TotalCopy {
  amountKopecks: number | null;
  caption: string;
  note: string;
}

export function describeTotal(s: OrderSnapshot): TotalCopy {
  const c = countItems(s.items);
  const open = c.searching + c.queued;
  const openText = `${positions(open)} ещё в подборе`;

  if (s.processing === 'cancelled') {
    return { amountKopecks: null, caption: 'Заявка отменена', note: 'Оплачивать ничего не нужно.' };
  }
  if (c.matched === 0) {
    return { amountKopecks: null, caption: 'Сумма появится после подбора', note: 'Покажем цену каждой позиции, как только подберём товар.' };
  }
  if (!s.invoice && open === 0) {
    return { amountKopecks: c.pricedKopecks, caption: `Предварительно · за ${positions(c.matched)}`, note: 'Подбор завершён, цены зафиксируем в счёте.' };
  }
  if (!s.invoice) {
    return {
      amountKopecks: c.pricedKopecks,
      caption: `Предварительно · за ${c.matched} из ${c.total} ${plural(c.total, ['позиции', 'позиций', 'позиций'])}`,
      note: `Итог может вырасти: ${openText}, ${oneOrMany(open, 'её', 'их')} цена пока неизвестна. Неоценённые позиции в сумму не входят.`,
    };
  }
  const paid = s.payment === 'paid';
  if (open > 0) {
    return {
      amountKopecks: s.invoice.amountKopecks,
      caption: `${paid ? 'Оплачено' : 'К оплате'} по счёту ${s.invoice.number}`,
      note: `${capitalize(openText)} и не ${oneOrMany(open, 'входит', 'входят')} в сумму. Когда подберём, выставим отдельный счёт — сумма этого счёта не изменится.`,
    };
  }
  return {
    amountKopecks: s.invoice.amountKopecks,
    caption: `Итог заявки · ${paid ? 'оплачено' : 'к оплате'}`,
    note: c.excluded ? `${capitalize(positions(c.excluded))} ${oneOrMany(c.excluded, 'исключена', 'исключены')} из заявки и не ${oneOrMany(c.excluded, 'оплачивается', 'оплачиваются')}.` : 'Все позиции заявки включены в счёт.',
  };
}

export const capitalize = (s: string) => (s ? s[0]!.toUpperCase() + s.slice(1) : s);
