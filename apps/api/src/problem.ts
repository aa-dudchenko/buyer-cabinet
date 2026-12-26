import type { Problem, ProblemCode } from '@bc/shared';

const STATUS: Record<ProblemCode, number> = {
  bad_request: 400,
  forbidden_origin: 403,
  not_found: 404,
  invalid_transition: 409,
  version_conflict: 409,
  payload_too_large: 413,
  unsupported_media_type: 415,
  idempotency_mismatch: 422,
  rate_limited: 429,
  internal: 500,
  demo_capacity: 503,
  unavailable: 503,
};

/** Ожидаемая ошибка API: текст безопасно показать клиенту. Всё остальное превращается в безликий 500. */
export class ApiError extends Error {
  readonly code: ProblemCode;
  constructor(code: ProblemCode, message: string, options?: ErrorOptions) {
    super(message, options);
    this.name = 'ApiError';
    this.code = code;
  }
}

export function problemResponse(code: ProblemCode, title: string, requestId: string): Response {
  const status = STATUS[code];
  const body: Problem = { type: 'about:blank', title, status, code, requestId };
  const headers = new Headers({ 'Content-Type': 'application/problem+json; charset=utf-8' });
  if (status === 429) headers.set('Retry-After', '60');
  return new Response(JSON.stringify(body), { status, headers });
}
