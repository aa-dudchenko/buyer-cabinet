import { fileURLToPath } from 'node:url';
import { ConfigError, loadMigrationConfig } from './config';
import { migrate } from './platform/db/migrate';

/** Отдельный шаг перед запуском новой версии: node dist/migrate.js */
try {
  const applied = await migrate({
    ...loadMigrationConfig(process.env),
    dir: fileURLToPath(new URL('../migrations', import.meta.url)),
    log: (message) => console.error(message),
  });
  console.log(applied.length > 0 ? `Применены миграции: ${applied.join(', ')}` : 'Схема уже актуальна');
} catch (e) {
  console.error(e instanceof ConfigError ? e.message : e);
  process.exitCode = 1;
}
