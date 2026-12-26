import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import type { FastifyInstance } from 'fastify';
import { afterAll, beforeAll, expect, it } from 'vitest';
import { createInvoiceFiles } from '../../src/modules/orders/infrastructure/invoiceFiles';
import { DEMO, PDF, problem, useHarness } from '../support/harness';

const h = useHarness();
let dir: string;
let app: FastifyInstance;

beforeAll(async () => {
  dir = await mkdtemp(join(tmpdir(), 'bc-site-'));
  const root = join(dir, 'web');
  await mkdir(join(root, 'assets'), { recursive: true });
  await mkdir(join(root, 'materials'));
  await Promise.all([
    writeFile(join(root, 'index.html'), '<!doctype html><title>Кабинет</title>'),
    writeFile(join(root, 'theme.js'), '1'),
    writeFile(join(root, 'assets', 'index-abc.js'), '1'),
    writeFile(join(root, 'materials', 'invoice-demo.pdf'), '%PDF-site'),
    writeFile(join(dir, 'secret.txt'), 'secret'),
  ]);
  app = await h.startApp({ webRoot: root, service: { invoiceFiles: createInvoiceFiles(root) } });
});
afterAll(() => rm(dir, { recursive: true, force: true }));

it('страница: CSP, запрет встраивания, проверка свежести при каждом открытии', async () => {
  const r = await app.inject('/?state=invoiced');
  expect(r.statusCode).toBe(200);
  expect(r.headers).toMatchObject({
    'content-type': 'text/html; charset=utf-8',
    'cache-control': 'public, max-age=0, must-revalidate',
    'x-content-type-options': 'nosniff',
    'referrer-policy': 'strict-origin-when-cross-origin',
    'strict-transport-security': 'max-age=31536000',
    'permissions-policy': 'camera=(), microphone=(), geolocation=(), payment=()',
  });
  for (const rule of ["default-src 'none'", "script-src 'self'", "connect-src 'self'", "frame-ancestors 'none'"]) expect(r.headers['content-security-policy']).toContain(rule);
  expect((await app.inject({ url: '/', headers: { 'if-none-match': r.headers.etag as string } })).statusCode).toBe(304);
});

it('файлы с хешем в имени кэшируются навсегда, theme.js сверяется каждый раз', async () => {
  expect((await app.inject('/assets/index-abc.js')).headers['cache-control']).toBe('public, max-age=31536000, immutable');
  expect((await app.inject('/theme.js')).headers['cache-control']).toBe('public, max-age=0, must-revalidate');
});

it('неизвестный адрес — честная 404, из папки сборки не выйти', async () => {
  for (const url of ['/nope', '/assets/nope.js', '/../secret.txt', '/%2e%2e/secret.txt', '/..%5csecret.txt', '/assets/..%2f..%2fsecret.txt']) {
    const r = await app.inject(url);
    expect(r.statusCode, url).toBeGreaterThanOrEqual(400);
    expect(r.statusCode, url).toBeLessThan(500);
    expect(r.body).not.toContain('secret"');
    expect(r.body).not.toBe('secret');
  }
  expect((await app.inject('/nope')).statusCode).toBe(404);
});

it('/api не попадает в раздачу статики', async () => {
  const v = h.visitor(app);
  expect(problem(await v.get('/api/index.html'))).toBe('404 not_found');
  expect(problem(await v.get('/api/'))).toBe('404 not_found');
});

it('счёт — фиксированный файл: имя из адреса в путь не попадает', async () => {
  const v = h.visitor(app);
  expect((await v.get(PDF)).body).toBe('%PDF-site');
  for (const name of ['..%2f..%2fsecret.txt', 'DEMO-853934', '%00']) {
    expect(problem(await v.get(`/api/orders/853933/invoices/${name}/pdf`))).toBe('404 not_found');
  }
  const missing = h.visitor(await h.startApp({ service: { invoiceFiles: createInvoiceFiles(join(dir, 'nope')) } }));
  const r = await missing.get(PDF);
  expect(problem(r)).toBe('503 unavailable');
  expect(r.body).not.toContain('nope');
  expect((await missing.post(`${DEMO}/scenario`, { scenario: 'received' })).statusCode).toBe(200);
});
