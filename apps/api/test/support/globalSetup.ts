import { existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import type { TestProject } from 'vitest/node';
import { createMigratedDatabase, dropDatabase } from './databases';

declare module 'vitest' {
  interface ProvidedContext {
    templateDatabase: string;
  }
}

/** Один раз на прогон: база-шаблон, от которой каждый файл тестов получает свою копию. */
export default async function setup(project: TestProject) {
  const env = fileURLToPath(new URL('../../../../.env', import.meta.url));
  if (existsSync(env)) process.loadEnvFile(env); // пароль базы мог быть изменён в .env
  const template = `bc_test_${process.pid}_template`;
  await createMigratedDatabase(template);
  project.provide('templateDatabase', template);
  return () => dropDatabase(template);
}
