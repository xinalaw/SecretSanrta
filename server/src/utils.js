import crypto from 'node:crypto';

/** Криптостойкий случайный токен для секретных ссылок. */
export function newToken(bytes = 18) {
  return crypto.randomBytes(bytes).toString('base64url');
}

export class HttpError extends Error {
  constructor(status, message) {
    super(message);
    this.status = status;
  }
}

/** Обёртка для async-обработчиков Express: ошибки уходят в общий обработчик. */
export const asyncHandler = (fn) => (req, res, next) =>
  Promise.resolve(fn(req, res, next)).catch(next);

/** Нарушение уникального индекса в PostgreSQL. */
export const isUniqueViolation = (err) => err?.code === '23505';
