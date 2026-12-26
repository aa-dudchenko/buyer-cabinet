import { DEMO_ACTION_IDS, SCENARIO_IDS } from '@bc/shared';
import * as v from 'valibot';
import { AppError } from '../../../platform/errors';

const Version = v.pipe(v.number(), v.integer(), v.minValue(1), v.maxValue(1_000_000));

export const DecisionBody = v.strictObject({ answer: v.picklist(['invoice_now', 'wait_all']), expectedVersion: Version });
export const PaymentReportBody = v.strictObject({ expectedVersion: Version });
export const DemoActionBody = v.strictObject({ action: v.picklist(DEMO_ACTION_IDS), expectedVersion: Version });
export const DemoScenarioBody = v.strictObject({ scenario: v.picklist(SCENARIO_IDS) });

const IdempotencyKey = v.pipe(v.string(), v.uuid());

export function parseBody<S extends v.GenericSchema>(schema: S, body: unknown): v.InferOutput<S> {
  const parsed = v.safeParse(schema, body);
  if (parsed.success) return parsed.output;
  throw new AppError('bad_request', `Некорректное поле: ${v.getDotPath(parsed.issues[0]) ?? 'тело запроса'}`);
}

export function parseIdempotencyKey(header: unknown): string {
  const parsed = v.safeParse(IdempotencyKey, header);
  if (parsed.success) return parsed.output;
  throw new AppError('bad_request', 'Нужен заголовок Idempotency-Key с UUID');
}
