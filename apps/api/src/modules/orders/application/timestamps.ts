import type { OrderDates, OrderState } from '@bc/shared';

const utc = (iso: string) => new Date(iso).toISOString();

/**
 * Одно представление времени на всю серверную часть — UTC ISO. В учебных данных время записано со
 * смещением +03:00, а timestamptz смещения не хранит: без этого ответ команды отличался бы от чтения.
 */
export function withUtcTimestamps(state: OrderState): OrderState {
  return {
    ...state,
    createdAt: utc(state.createdAt),
    dates: Object.fromEntries(Object.entries(state.dates).map(([k, v]) => [k, utc(v as string)])) as OrderDates,
    invoice: state.invoice && { ...state.invoice, issuedAt: utc(state.invoice.issuedAt) },
    events: state.events.map((e) => ({ ...e, at: utc(e.at) })),
  };
}
