const TZ = 'Europe/Moscow';

const dayMonth = new Intl.DateTimeFormat('ru-RU', { day: 'numeric', month: 'long', timeZone: TZ });
const dayMonthShort = new Intl.DateTimeFormat('ru-RU', { day: 'numeric', month: 'short', timeZone: TZ });
const time = new Intl.DateTimeFormat('ru-RU', { hour: '2-digit', minute: '2-digit', timeZone: TZ });

/** «14 декабря» */
export const formatDay = (iso: string) => dayMonth.format(new Date(iso));

/** «14 дек., 09:12» */
export const formatDayTime = (iso: string) =>
  `${dayMonthShort.format(new Date(iso))}, ${time.format(new Date(iso))}`;

/** Русское склонение: plural(9, ['позиция', 'позиции', 'позиций']) → «позиций». */
export function plural(n: number, forms: readonly [string, string, string]): string {
  const mod10 = n % 10;
  const mod100 = n % 100;
  if (mod10 === 1 && mod100 !== 11) return forms[0];
  if (mod10 >= 2 && mod10 <= 4 && (mod100 < 12 || mod100 > 14)) return forms[1];
  return forms[2];
}

export const positions = (n: number) => `${n} ${plural(n, ['позиция', 'позиции', 'позиций'])}`;

/** «2-3 рабочих дня» → «2–3 рабочих дня» (типографское тире в диапазонах). */
export const typographDash = (s: string) => s.replace(/(\d)\s*-\s*(\d)/g, '$1–$2');

/** Сжать подряд идущие номера: [1,2,3,5,8,9] → «1–3, 5, 8–9». */
export function formatIdRanges(ids: readonly number[]): string {
  const sorted = [...ids].sort((a, b) => a - b);
  const parts: string[] = [];
  let i = 0;
  while (i < sorted.length) {
    let j = i;
    while (j + 1 < sorted.length && sorted[j + 1] === sorted[j]! + 1) j++;
    parts.push(j > i ? `${sorted[i]}–${sorted[j]}` : `${sorted[i]}`);
    i = j + 1;
  }
  return parts.join(', ');
}

/** Неразрывный пробел между числом и единицей: «3 м», «2 шт.» не разрываются переносом строки. */
export const keepUnits = (s: string) => s.replace(/(\d)\s+(мм|м|шт\.?|кг|л)(?=[\s,.)]|$)/g, '$1\u00a0$2');
