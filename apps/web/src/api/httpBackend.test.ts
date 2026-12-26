import { buildScenario } from '@bc/shared';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { httpBackend } from './httpBackend';
import { loadInvoiceFile } from './invoiceFile';

const order = buildScenario('invoiced');
const ok = () => Response.json({ order });
const down = () => Response.json({ code: 'unavailable', title: 'База данных временно недоступна' }, { status: 503 });
const fetchMock = vi.fn<typeof fetch>();
/** Сервер принял соединение и молчит: ответа нет, пока клиент сам не оборвёт запрос. */
const hang: typeof fetch = (_url, init) => new Promise((_resolve, reject) => init!.signal!.addEventListener('abort', () => reject(init!.signal!.reason as Error)));

beforeEach(() => {
  vi.stubGlobal('fetch', fetchMock.mockReset());
  // AbortSignal.timeout не подчиняется поддельным часам
  vi.spyOn(AbortSignal, 'timeout').mockImplementation((ms) => {
    const controller = new AbortController();
    setTimeout(() => controller.abort(), ms);
    return controller.signal;
  });
  vi.useFakeTimers();
});
afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

describe('httpBackend', () => {
  it('зависший сервер: чтение сдаётся за 6 секунд вместе с повтором', async () => {
    fetchMock.mockImplementation(hang);
    const result = expect(httpBackend.load()).rejects.toMatchObject({ code: 'offline' });
    await vi.advanceTimersByTimeAsync(6700);
    await result;
    expect(fetchMock).toHaveBeenCalledOnce();
  });

  it('краткий сбой чтения незаметен', async () => {
    fetchMock.mockResolvedValueOnce(down()).mockResolvedValueOnce(ok());
    const result = httpBackend.load();
    await vi.advanceTimersByTimeAsync(700);
    expect((await result).number).toBe('853933');
  });

  it('повтор действия идёт с тем же ключом, новое действие — с новым', async () => {
    fetchMock.mockRejectedValueOnce(new TypeError('network')).mockImplementation(async () => ok());
    const result = httpBackend.reportPayment(order);
    await vi.advanceTimersByTimeAsync(700);
    await result;
    await httpBackend.reportPayment(order);
    const keys = fetchMock.mock.calls.map(([, init]) => new Headers(init!.headers).get('Idempotency-Key'));
    expect(keys[0]).toBe(keys[1]);
    expect(keys[2]).not.toBe(keys[0]);
  });
});

describe('файл счёта', () => {
  it('принимает только PDF; ошибка сервера приходит словами', async () => {
    fetchMock.mockResolvedValueOnce(new Response('%PDF-', { headers: { 'Content-Type': 'application/pdf' } }));
    expect((await loadInvoiceFile('/pdf')).size).toBe(5);
    fetchMock.mockResolvedValueOnce(down());
    await expect(loadInvoiceFile('/pdf')).rejects.toMatchObject({ code: 'unavailable', message: 'База данных временно недоступна' });
    fetchMock.mockResolvedValueOnce(new Response('<html>', { headers: { 'Content-Type': 'text/html' } }));
    await expect(loadInvoiceFile('/pdf')).rejects.toMatchObject({ code: 'offline' });
  });
});
