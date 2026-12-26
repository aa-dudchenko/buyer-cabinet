import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { INVOICE_PDF_PATH } from '@bc/shared';
import { AppError } from '../../../platform/errors';
import type { InvoiceFiles } from '../application/ports';

/** Учебный счёт один на все состояния и лежит в сборке интерфейса: он же нужен режиму без сервера. */
export function createInvoiceFiles(webRoot: string): InvoiceFiles {
  const path = join(webRoot, INVOICE_PDF_PATH);
  return {
    async read() {
      try {
        return await readFile(path);
      } catch (e) {
        throw new AppError('unavailable', 'Файл счёта временно недоступен', { cause: e });
      }
    },
  };
}
