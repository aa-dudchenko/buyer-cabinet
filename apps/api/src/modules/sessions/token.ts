import { createHash, randomBytes } from 'node:crypto';

const TOKEN = /^[A-Za-z0-9_-]{43}$/;

export const newToken = (): string => randomBytes(32).toString('base64url');

/** В базе лежит только хеш: утечка базы не даёт войти в чужую сессию. */
export const sessionIdOf = (token: string): string => createHash('sha256').update(token).digest('base64url');

export const isToken = (value: string | undefined): value is string => value !== undefined && TOKEN.test(value);
