import { expect, it } from 'vitest';
import { formatIdRanges, keepUnits, plural, typographDash } from './format';
import { formatRub } from './money';

const plain = (s: string) => s.replace(/[\u00a0\u202f]/g, ' ');

it('formatRub: целые копейки, без лишних нулей', () => {
  expect(plain(formatRub(13_178_600))).toBe('131 786 ₽');
  expect(plain(formatRub(203_800))).toBe('2 038 ₽');
  expect(plain(formatRub(12_345))).toBe('123,45 ₽');
  expect(() => formatRub(1.5)).toThrow();
});

it('склонения, диапазоны, неразрывные единицы', () => {
  const forms = ['позиция', 'позиции', 'позиций'] as const;
  expect([1, 3, 11, 21].map((n) => plural(n, forms))).toEqual(['позиция', 'позиции', 'позиций', 'позиция']);
  expect(formatIdRanges([1, 2, 3, 5, 8, 9])).toBe('1–3, 5, 8–9');
  expect(typographDash('2-3 рабочих дня')).toBe('2–3 рабочих дня');
  expect(keepUnits('Труба DN160, 3 м')).toBe('Труба DN160, 3\u00a0м');
  expect(keepUnits('DN110 45°')).toBe('DN110 45°');
});
