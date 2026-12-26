import { runner } from 'node-pg-migrate';
import pg from 'pg';

interface MigrateOptions {
  databaseUrl: string;
  dir: string;
  /** Роль приложения: получает работу с данными, но не со схемой. null — приложение ходит владельцем. */
  appRole: string | null;
  log?: (message: string) => void;
}

/** Повторный запуск безопасен. Одновременные ждут друг друга на advisory lock. */
export async function migrate({ databaseUrl, dir, appRole, log = () => {} }: MigrateOptions): Promise<string[]> {
  const client = new pg.Client({ connectionString: databaseUrl, connectionTimeoutMillis: 10_000 });
  await client.connect();
  try {
    const applied = await runner({
      dbClient: client,
      dir,
      direction: 'up',
      // журнал миграций в своей схеме: приложению он не виден
      migrationsSchema: 'migrations',
      createMigrationsSchema: true,
      migrationsTable: 'applied',
      advisoryLockMode: 'wait',
      log: () => {},
      logger: { debug: () => {}, info: () => {}, warn: log, error: log },
    });
    if (appRole !== null) {
      const role = client.escapeIdentifier(appRole);
      await client.query(`GRANT USAGE ON SCHEMA public TO ${role}; GRANT SELECT, INSERT, UPDATE, DELETE ON ALL TABLES IN SCHEMA public TO ${role}`);
    }
    return applied.map((m) => m.name);
  } finally {
    await client.end();
  }
}
