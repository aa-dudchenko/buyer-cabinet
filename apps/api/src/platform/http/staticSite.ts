import { extname, relative } from 'node:path';
import fastifyStatic from '@fastify/static';
import type { FastifyInstance } from 'fastify';

const CSP =
  "default-src 'none'; script-src 'self'; style-src 'self'; font-src 'self'; img-src 'self' data:; connect-src 'self'; base-uri 'none'; form-action 'none'; frame-ancestors 'none'";

/** Собранный интерфейс с того же origin, что и API: иначе cookie сессии стала бы сторонней. */
export async function staticSite(site: FastifyInstance, { root }: { root: string }) {
  site.addHook('onRequest', async (_request, reply) => {
    reply.headers({
      'X-Content-Type-Options': 'nosniff',
      'Referrer-Policy': 'strict-origin-when-cross-origin',
      'Strict-Transport-Security': 'max-age=31536000',
    });
  });

  await site.register(fastifyStatic, {
    root,
    cacheControl: false, // своё правило ниже
    setHeaders(reply, path) {
      // имена файлов в assets содержат хеш содержимого, остальные браузер каждый раз сверяет по ETag
      const hashed = /^assets[\\/]/.test(relative(root, path));
      reply.header('Cache-Control', hashed ? 'public, max-age=31536000, immutable' : 'public, max-age=0, must-revalidate');
      if (extname(path) === '.html') {
        reply.header('Content-Security-Policy', CSP);
        reply.header('Permissions-Policy', 'camera=(), microphone=(), geolocation=(), payment=()');
      }
    },
  });
}
