import type { Problem, ProblemCode } from '@bc/shared';
import type { FastifyReply } from 'fastify';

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

export function sendProblem(reply: FastifyReply, code: ProblemCode, title: string) {
  const status = STATUS[code];
  const body: Problem = { type: 'about:blank', title, status, code, requestId: reply.request.id };
  if (status === 429) reply.header('Retry-After', '60');
  return reply.code(status).type('application/problem+json; charset=utf-8').send(JSON.stringify(body));
}
