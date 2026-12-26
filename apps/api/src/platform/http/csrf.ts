import type { FastifyRequest } from 'fastify';
import { AppError } from '../errors';

/**
 * CSRF: изменяющие запросы принимаем только со своей страницы. Второй слой поверх SameSite=Strict,
 * который пропускает запросы с соседних поддоменов. Свой origin берётся из настроек: за TLS-прокси
 * сервер видит http и внутренний хост.
 */
export function assertSameOrigin({ headers }: FastifyRequest, publicOrigin: string) {
  const site = headers['sec-fetch-site'];
  // старые браузеры без Sec-Fetch-* всё равно присылают Origin на POST; не-браузерам CSRF не грозит
  const foreign = site !== undefined ? site !== 'same-origin' : headers.origin !== undefined && headers.origin !== publicOrigin;
  if (foreign) throw new AppError('forbidden_origin', 'Запрос с другого сайта отклонён');
}
