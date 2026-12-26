import { buildScenario, type OrderState } from '@bc/shared';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { effectScope } from 'vue';
import { BackendError, type OrderBackend } from '../api/backend';
import { localBackend } from '../api/localBackend';
import { useOrder } from './useOrder';

const fail = (code: string) => async (): Promise<OrderState> => {
  throw new BackendError(code, `ошибка ${code}`);
};
const live = (over: Partial<OrderBackend> = {}): OrderBackend => ({
  ...localBackend,
  mode: 'live',
  load: async () => buildScenario('invoiced'),
  invoiceHref: (n) => `/api/${n}`,
  ...over,
});

const notify = vi.fn();
let scope = effectScope();
async function open(backend: OrderBackend) {
  const order = scope.run(() => useOrder(notify, backend))!;
  await order.ready;
  return order;
}

beforeEach(() => {
  scope = effectScope();
  notify.mockReset();
  sessionStorage.clear();
  window.history.replaceState(null, '', '/');
});
afterEach(() => scope.stop());

describe('useOrder', () => {
  it('сервер отвечает — работаем с ним, счёт берём из API', async () => {
    const o = await open(live());
    expect(o.mode.value).toBe('live');
    expect(o.snapshot.value!.invoice!.href).toBe('/api/DEMO-853933');
  });

  it('сервера нет — заявка всё равно открывается, счёт ведёт на статический файл', async () => {
    const o = await open(live({ load: fail('offline') }));
    expect(o.mode.value).toBe('local');
    expect(o.canReconnect.value).toBe(true);
    expect(o.snapshot.value!.invoice!.href).toContain('materials/invoice-demo.pdf');
    expect(await o.reportPayment()).toBe(true);
    expect(o.snapshot.value!.payment).toBe('verifying');
  });

  it('действие покупателя при обрыве связи: ошибка видна, статус не меняется', async () => {
    const o = await open(live({ reportPayment: fail('offline') }));
    expect(await o.reportPayment()).toBe(false);
    expect(o.snapshot.value!.payment).toBe('awaiting_payment');
    expect(o.mode.value).toBe('live');
    expect(notify).toHaveBeenCalledWith('ошибка offline', 'error');
    expect(o.pending.value).toBe(false);
  });

  it('квота демо-сервера исчерпана — то же действие выполняется в браузере', async () => {
    const o = await open(live({ reportPayment: fail('demo_capacity') }));
    expect(await o.reportPayment()).toBe(true);
    expect(o).toMatchObject({ mode: { value: 'local' }, pending: { value: false } });
    expect(o.snapshot.value!.payment).toBe('verifying');
  });

  it('конфликт версий — показываем актуальное состояние и объясняем', async () => {
    const load = vi.fn().mockResolvedValueOnce(buildScenario('invoiced')).mockResolvedValue(buildScenario('assembling'));
    const o = await open(live({ load, reportPayment: fail('version_conflict') }));
    expect(await o.reportPayment()).toBe(false);
    expect(o.snapshot.value!.processing).toBe('assembling');
    expect(notify).toHaveBeenCalledOnce();
  });

  it('двойной клик отправляет один запрос', async () => {
    const reportPayment = vi.fn(localBackend.reportPayment);
    const o = await open(live({ reportPayment }));
    await Promise.all([o.reportPayment(), o.reportPayment()]);
    expect(reportPayment).toHaveBeenCalledOnce();
  });

  it('?state=… применяется один раз и уходит из адреса; мусор игнорируется', async () => {
    window.history.replaceState(null, '', '/?state=decision');
    expect((await open(localBackend)).scenario.value).toBe('decision');
    expect(window.location.search).toBe('');
    window.history.replaceState(null, '', '/?state=__proto__');
    expect((await open(localBackend)).scenario.value).toBe('decision');
  });

  it('повреждённое хранилище не ломает локальный режим', async () => {
    sessionStorage.setItem('bc-order-v1', '{oops');
    expect((await open(localBackend)).scenario.value).toBe('invoiced');
  });
});
