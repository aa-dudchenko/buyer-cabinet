import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { formatIdRanges, keepUnits, plural, typographDash } from './format';
import { formatRub } from './money';
import { SCENARIOS, buildSnapshot, type ScenarioId } from './scenarios';
import { buildStages, countItems, describeStatus, describeTotal, etaSummary } from './statusModel';
import type { OrderDto } from './types';

const order = JSON.parse(readFileSync(new URL('../../public/data/order-853933.json', import.meta.url), 'utf8')) as OrderDto;
const snap = (id: ScenarioId) => buildSnapshot(order, id);
const nbsp = (s: string) => s.replace(/[  ]/g, ' ');

describe('учебные данные', () => {
  it('сумма строки = количество × цена', () => {
    for (const item of order.items.filter((i) => i.status === 'matched')) {
      expect(item.lineTotalKopecks).toBe(item.quantity * item.unitPriceKopecks!);
    }
  });

  it('итог по подобранным позициям = 131 786 ₽ и совпадает с totalKopecks', () => {
    const s = snap('invoiced');
    expect(countItems(s.items).pricedKopecks).toBe(13_178_600);
    expect(countItems(s.items).pricedKopecks).toBe(order.totalKopecks);
    expect(s.invoice!.amountKopecks).toBe(order.totalKopecks);
  });

  it('счётчики совпадают с processedCount / totalCount', () => {
    const c = countItems(snap('invoiced').items);
    expect(c.matched).toBe(order.processedCount);
    expect(c.total).toBe(order.totalCount);
  });
});

describe('деньги и форматирование', () => {
  it('formatRub', () => {
    expect(nbsp(formatRub(13_178_600))).toBe('131 786 ₽');
    expect(nbsp(formatRub(203_800))).toBe('2 038 ₽');
    expect(nbsp(formatRub(12_345))).toBe('123,45 ₽');
    expect(() => formatRub(1.5)).toThrow();
  });

  it('склонение и диапазоны', () => {
    expect(plural(1, ['позиция', 'позиции', 'позиций'])).toBe('позиция');
    expect(plural(3, ['позиция', 'позиции', 'позиций'])).toBe('позиции');
    expect(plural(11, ['позиция', 'позиции', 'позиций'])).toBe('позиций');
    expect(plural(21, ['позиция', 'позиции', 'позиций'])).toBe('позиция');
    expect(formatIdRanges([1, 2, 3, 5, 8, 9])).toBe('1–3, 5, 8–9');
    expect(typographDash('2-3 рабочих дня')).toBe('2–3 рабочих дня');
    expect(keepUnits('Труба DN160, 3 м')).toBe('Труба DN160, 3\u00a0м');
    expect(keepUnits('SN4, 3000 мм')).toBe('SN4, 3000\u00a0мм');
    expect(keepUnits('DN110 45°')).toBe('DN110 45°');
  });
});

describe('сценарии', () => {
  it('исходный сценарий отражает order.json: не оплачено, счёт есть, 1 позиция в подборе', () => {
    const s = snap('invoiced');
    expect(s.payment).toBe('awaiting_payment');
    expect(s.invoice?.href).toBe(order.invoice.url);
    expect(s.items.find((i) => i.id === 10)).toMatchObject({ state: 'searching', offer: null });
  });

  it('неподобранная позиция никогда не получает цену 0', () => {
    for (const { id } of SCENARIOS) {
      for (const item of snap(id).items) {
        if (item.state !== 'matched') expect(item.offer).toBeNull();
        else expect(item.offer!.unitPriceKopecks).toBeGreaterThan(0);
      }
    }
  });

  it('счёт и комплектация — только после выставления счёта / оплаты', () => {
    for (const { id } of SCENARIOS) {
      const s = snap(id);
      if (s.payment === 'not_invoiced') expect(s.invoice).toBeNull();
      else expect(s.invoice).not.toBeNull();
      if (['assembling', 'shipped', 'completed'].includes(s.processing)) expect(s.payment).toBe('paid');
    }
  });

  it('промежуточный подбор: 6 из 10, предварительная сумма без неоценённых', () => {
    const s = snap('matching');
    const c = countItems(s.items);
    expect(c.matched).toBe(6);
    expect(c.pricedKopecks).toBe(6_432_400);
    expect(describeTotal(s).isFinal).toBe(false);
  });

  it('итог помечен как неокончательный, пока есть позиции в подборе', () => {
    expect(describeTotal(snap('invoiced')).isFinal).toBe(false);
    expect(describeTotal(snap('completed')).isFinal).toBe(true);
    expect(describeTotal(snap('received')).amountKopecks).toBeNull();
  });

  it('действие покупателя требуется только в «нужен ответ» и «ожидает оплаты»', () => {
    const actions = Object.fromEntries(SCENARIOS.map(({ id }) => [id, describeStatus(snap(id)).action]));
    expect(actions).toEqual({
      received: 'none', matching: 'none', decision: 'decision', invoiced: 'pay',
      verifying: 'none', assembling: 'none', shipped: 'none', completed: 'none',
    });
  });

  it('степпер: ровно один текущий этап, кроме выполненной заявки', () => {
    for (const { id } of SCENARIOS) {
      const stages = buildStages(snap(id));
      const current = stages.filter((st) => st.state === 'current' || st.state === 'attention');
      expect(current.length).toBe(id === 'completed' ? 0 : 1);
    }
  });

  it('история растёт от сценария к сценарию', () => {
    const lengths = SCENARIOS.map(({ id }) => snap(id).history.length);
    expect([...lengths].sort((a, b) => a - b)).toEqual(lengths);
  });

  it('сводка по срокам группирует позиции', () => {
    expect(etaSummary(snap('assembling').items)).toContain('позиции 1–7 — 2–3 рабочих дня после оплаты');
    expect(etaSummary(snap('assembling').items)).toContain('позиции 8–9 — 5–7 рабочих дней после оплаты');
  });
});
