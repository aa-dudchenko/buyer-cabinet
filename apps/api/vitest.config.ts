import { defineConfig } from 'vitest/config';

// Интеграционные тесты идут на настоящем PostgreSQL. У каждого файла своя база, поэтому файлы выполняются параллельно.
export default defineConfig({
  test: {
    include: ['test/{unit,integration}/**/*.test.ts'],
    globalSetup: ['test/support/globalSetup.ts'],
    maxWorkers: 4, // не занимаем все соединения базы и всю машину
  },
});
