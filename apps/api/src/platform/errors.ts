import type { ProblemCode } from '@bc/shared';

/** Ожидаемая ошибка: текст безопасно показать покупателю. Всё остальное превращается в безликий `internal`. */
export class AppError extends Error {
  readonly code: ProblemCode;
  constructor(code: ProblemCode, message: string, options?: ErrorOptions) {
    super(message, options);
    this.name = 'AppError';
    this.code = code;
  }
}
