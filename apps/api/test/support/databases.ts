import { fileURLToPath } from 'node:url';
import pg from 'pg';
import { migrate } from '../../src/platform/db/migrate';

const DEFAULT_ADMIN_URL = 'postgres://bc_owner:ownerdev@127.0.0.1:5433/postgres';
const APP_ROLE = 'bc_test_app';
const APP_PASSWORD = 'bc_test_app';
const MIGRATIONS = fileURLToPath(new URL('../../migrations', import.meta.url));

const adminUrl = () => process.env.TEST_DATABASE_URL || DEFAULT_ADMIN_URL;

/** Владелец схемы: им выполняются миграции и проверки «в обход приложения». */
export function ownerUrl(database: string): string {
  const url = new URL(adminUrl());
  url.pathname = `/${database}`;
  return url.href;
}

/** Роль приложения — без прав на схему, как в продакшене. */
export function appUrl(database: string): string {
  const url = new URL(ownerUrl(database));
  url.username = APP_ROLE;
  url.password = APP_PASSWORD;
  return url.href;
}

async function admin(sql: string) {
  const client = new pg.Client({ connectionString: adminUrl(), connectionTimeoutMillis: 5000 });
  try {
    await client.connect();
  } catch (cause) {
    throw new Error('Нет тестовой базы. Запустите её: pnpm db:up (адрес — TEST_DATABASE_URL)', { cause });
  }
  try {
    await client.query(sql);
  } finally {
    await client.end();
  }
}

async function ensureAppRole() {
  // «уже есть» (42710) и «создана одновременно с нами» (23505) — нормальные исходы
  await admin(`CREATE ROLE ${APP_ROLE} LOGIN PASSWORD '${APP_PASSWORD}'`).catch((e: unknown) => {
    if (!(e instanceof pg.DatabaseError) || !['42710', '23505'].includes(e.code ?? '')) throw e;
  });
}

/** Удаляет и создаёт только базы с тестовыми именами, чужую не тронет даже по ошибке. */
function assertTestName(name: string) {
  if (!/^bc_(test|e2e)_[a-z0-9_]+$/.test(name)) throw new Error(`Не тестовая база: ${name}`);
}

export async function dropDatabase(name: string) {
  assertTestName(name);
  await admin(`DROP DATABASE IF EXISTS ${name} WITH (FORCE)`);
}

export async function createEmptyDatabase(name: string) {
  await dropDatabase(name);
  await admin(`CREATE DATABASE ${name}`);
}

export async function createMigratedDatabase(name: string) {
  await ensureAppRole();
  await createEmptyDatabase(name);
  await runMigrations(name);
}

export const runMigrations = (name: string) => migrate({ databaseUrl: ownerUrl(name), dir: MIGRATIONS, appRole: APP_ROLE });

/** Копия шаблона — десятки миллисекунд вместо прогона миграций для каждого файла тестов. */
export async function cloneDatabase(template: string, name: string) {
  assertTestName(name);
  await admin(`CREATE DATABASE ${name} TEMPLATE ${template}`);
}
