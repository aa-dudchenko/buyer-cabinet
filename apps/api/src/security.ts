import type { Context } from 'hono';
import { getCookie, setCookie } from 'hono/cookie';
import { ApiError } from './problem';

const COOKIE = '__Host-bc_session';
const TOKEN = /^[A-Za-z0-9_-]{43}$/;

const base64url = (bytes: Uint8Array) =>
  btoa(String.fromCharCode(...bytes)).replaceAll('+', '-').replaceAll('/', '_').replaceAll('=', '');

export interface SessionToken {
  token: string;
  /** В базе лежит только хеш: утечка базы не даёт войти в чужую сессию. */
  id: string;
}

async function withId(token: string): Promise<SessionToken> {
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(token));
  return { token, id: base64url(new Uint8Array(digest)) };
}

export const newSessionToken = () => withId(base64url(crypto.getRandomValues(new Uint8Array(32))));

export async function readSession(c: Context): Promise<SessionToken | null> {
  const token = getCookie(c, COOKIE);
  return token && TOKEN.test(token) ? withId(token) : null;
}

export function writeSessionCookie(c: Context, session: SessionToken, ttlSeconds: number) {
  // префикс __Host- запрещает поддомену или http-странице подменить cookie
  setCookie(c, COOKIE, session.token, { path: '/', secure: true, httpOnly: true, sameSite: 'Strict', maxAge: ttlSeconds });
}

/**
 * CSRF: изменяющие запросы принимаем только со своей страницы. Второй слой поверх SameSite=Strict:
 * *.workers.dev и *.github.io делят домен с чужими сайтами.
 */
export function assertSameOrigin(request: Request) {
  const site = request.headers.get('Sec-Fetch-Site');
  if (site !== null) {
    if (site !== 'same-origin') throw new ApiError('forbidden_origin', 'Запрос с другого сайта отклонён');
    return;
  }
  // старые браузеры без Sec-Fetch-* всё равно присылают Origin на POST; не-браузерам CSRF не грозит
  const origin = request.headers.get('Origin');
  if (origin !== null && origin !== new URL(request.url).origin) {
    throw new ApiError('forbidden_origin', 'Запрос с другого сайта отклонён');
  }
}

/** Ключ для rate limit. IPv6 режем до /64: такая подсеть есть у каждого домашнего пользователя целиком. */
export function clientKey(request: Request): string {
  const ip = request.headers.get('CF-Connecting-IP') ?? 'local';
  if (!ip.includes(':')) return ip;
  const [head = '', tail] = ip.toLowerCase().split('::');
  const left = head ? head.split(':') : [];
  if (tail !== undefined) {
    const right = tail ? tail.split(':') : [];
    while (left.length + right.length < 8) left.push('0');
    left.push(...right);
  }
  return `${left.slice(0, 4).map((h) => h.replace(/^0+(?=.)/, '')).join(':')}::/64`;
}

export async function enforceLimit(limiter: RateLimit, key: string) {
  let success = true;
  try {
    ({ success } = await limiter.limit({ key }));
  } catch (e) {
    // сбой лимитера не должен ронять кабинет: за ним стоит суточный бюджет записи
    console.warn(JSON.stringify({ level: 'warn', msg: 'rate limiter failed', error: String(e) }));
  }
  if (!success) throw new ApiError('rate_limited', 'Слишком много запросов. Подождите минуту и повторите');
}
