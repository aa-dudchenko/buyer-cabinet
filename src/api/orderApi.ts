import type { OrderDto } from '../domain/types';

/**
 * Слой доступа к данным. Сейчас — статический JSON рядом со сборкой,
 * в продакшене — GET /api/orders/:number (см. docs/backend.md).
 * Компоненты знают только об этой функции, поэтому замена источника
 * не затронет интерфейс.
 */
export async function fetchOrder(number: string, signal?: AbortSignal): Promise<OrderDto> {
  const response = await fetch(assetUrl(`data/order-${encodeURIComponent(number)}.json`), {
    signal,
    cache: 'no-cache',
  });
  if (!response.ok) throw new Error(`Заявка ${number} не найдена (HTTP ${response.status})`);
  const data: unknown = await response.json();
  assertOrder(data);
  return data;
}

/** Путь из данных (/materials/x.pdf) → URL относительно места публикации сборки. */
export function assetUrl(path: string): string {
  return `${import.meta.env.BASE_URL}${path.replace(/^\/+/, '')}`;
}

/** Минимальная проверка контракта: лучше понятная ошибка, чем «undefined» в интерфейсе. */
function assertOrder(data: unknown): asserts data is OrderDto {
  const o = data as Partial<OrderDto> | null;
  const ok =
    !!o &&
    typeof o.number === 'string' &&
    Array.isArray(o.items) &&
    typeof o.payer?.name === 'string' &&
    typeof o.invoice?.url === 'string' &&
    o.items.every((i) => typeof i.id === 'number' && typeof i.clientName === 'string' && Number.isInteger(i.quantity));
  if (!ok) throw new Error('Данные заявки повреждены или имеют неожиданный формат');
}
