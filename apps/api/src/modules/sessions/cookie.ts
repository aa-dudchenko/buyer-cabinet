import type { FastifyReply, FastifyRequest } from 'fastify';
import { isToken, newToken, sessionIdOf } from './token';

const COOKIE = '__Host-bc_session';

export function readSessionId(request: FastifyRequest): string | null {
  const token = request.cookies[COOKIE];
  return isToken(token) ? sessionIdOf(token) : null;
}

/** Готовит новую сессию. Cookie ставится отдельно, когда сессия уже записана в базу. */
export function prepareSession(ttlMs: number) {
  const token = newToken();
  return {
    id: sessionIdOf(token),
    writeCookie(reply: FastifyReply) {
      // префикс __Host- запрещает поддомену или http-странице подменить cookie
      reply.setCookie(COOKIE, token, { path: '/', secure: true, httpOnly: true, sameSite: 'strict', maxAge: Math.floor(ttlMs / 1000) });
    },
  };
}
