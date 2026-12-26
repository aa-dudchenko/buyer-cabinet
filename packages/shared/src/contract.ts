import type { DemoActionId, ScenarioId } from './demo';
import type { Decision, OrderState } from './types';

/** Контракт HTTP API. Один файл на фронтенд и бэкенд: разойтись они не могут — не соберутся. */
export interface OrderResponse {
  order: OrderState;
}
export interface DecisionRequest {
  answer: Decision;
  expectedVersion: number;
}
export interface PaymentReportRequest {
  expectedVersion: number;
}
export interface DemoActionRequest {
  action: DemoActionId;
  expectedVersion: number;
}
export interface DemoScenarioRequest {
  scenario: ScenarioId;
}

export type ProblemCode =
  | 'bad_request'
  | 'forbidden_origin'
  | 'not_found'
  | 'invalid_transition'
  | 'version_conflict'
  | 'idempotency_mismatch'
  | 'payload_too_large'
  | 'unsupported_media_type'
  | 'rate_limited'
  | 'demo_capacity'
  | 'unavailable'
  | 'internal';

/** RFC 9457, application/problem+json. */
export interface Problem {
  type: string;
  title: string;
  status: number;
  code: ProblemCode;
  requestId: string;
}
