const rubWhole = new Intl.NumberFormat('ru-RU', {
  style: 'currency',
  currency: 'RUB',
  minimumFractionDigits: 0,
  maximumFractionDigits: 0,
});

const rubFraction = new Intl.NumberFormat('ru-RU', {
  style: 'currency',
  currency: 'RUB',
  minimumFractionDigits: 2,
  maximumFractionDigits: 2,
});

/**
 * 13178600 → «131 786 ₽», 13178650 → «131 786,50 ₽».
 * Копейки показываем, только если они есть: интерфейс чище, а точность не теряется.
 */
export function formatRub(kopecks: number): string {
  if (!Number.isInteger(kopecks)) throw new Error(`Сумма должна быть в целых копейках: ${kopecks}`);
  return kopecks % 100 === 0 ? rubWhole.format(kopecks / 100) : rubFraction.format(kopecks / 100);
}

export function sumKopecks(values: readonly number[]): number {
  return values.reduce((acc, v) => acc + v, 0);
}
