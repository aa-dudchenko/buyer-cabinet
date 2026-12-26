import { offline, toBackendError } from './backend';

const TIMEOUT_MS = 30_000;

/** Файл счёта целиком. Ошибка приходит с текстом для покупателя, а не превращается в «сбой загрузки» браузера. */
export async function loadInvoiceFile(href: string): Promise<Blob> {
  let response: Response;
  let body: unknown;
  try {
    response = await fetch(href, { credentials: 'same-origin', signal: AbortSignal.timeout(TIMEOUT_MS) });
    if (response.ok) {
      const file = await response.blob();
      if (file.type.startsWith('application/pdf')) return file;
    }
    body = response.ok ? null : await response.json();
  } catch {
    throw offline();
  }
  throw toBackendError(body);
}

export function saveFile(file: Blob, name: string) {
  const url = URL.createObjectURL(file);
  const link = document.createElement('a');
  link.href = url;
  link.download = name;
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 60_000); // раньше нельзя: браузер мог ещё не дочитать файл
}
