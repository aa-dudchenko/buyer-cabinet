import js from '@eslint/js';
import vue from 'eslint-plugin-vue';
import globals from 'globals';
import ts from 'typescript-eslint';

const layer = (files, group, message) => ({
  files: [files],
  ignores: ['**/*.test.ts'],
  rules: { 'no-restricted-imports': ['error', { patterns: [{ group, message }] }] },
});

export default ts.config(
  { ignores: ['**/dist', '**/node_modules', 'test-results', 'playwright-report'] },
  js.configs.recommended,
  ...ts.configs.recommended,
  ...vue.configs['flat/recommended'],
  {
    files: ['**/*.vue'],
    languageOptions: { parserOptions: { parser: ts.parser }, globals: globals.browser },
    rules: {
      // форматирование — не дело линтера
      'vue/max-attributes-per-line': 'off',
      'vue/singleline-html-element-content-newline': 'off',
      'vue/multiline-html-element-content-newline': 'off',
      'vue/html-self-closing': 'off',
      'vue/html-indent': 'off',
      'vue/html-closing-bracket-newline': 'off',
      'vue/require-default-prop': 'off',
      'vue/return-in-computed-property': 'off', // полноту switch проверяет TypeScript
    },
  },
  { files: ['**/*.{ts,vue}'], rules: { 'no-undef': 'off' } }, // это проверяет TypeScript
  { files: ['apps/web/public/*.js'], languageOptions: { globals: globals.browser } },
  { files: ['e2e/**'], rules: { 'no-empty-pattern': 'off' } }, // сигнатура фикстур Playwright
  { files: ['scripts/**', 'apps/api/scripts/**'], languageOptions: { globals: { ...globals.node, ...globals.browser } } },
  // Зависимости между слоями направлены внутрь: http → application → domain, инфраструктура реализует порты
  layer('packages/shared/src/**', ['node:*', '@fastify/*', 'fastify', 'pg', 'kysely', 'vue'], 'Ядро не знает ни о сети, ни о базе, ни о платформе'),
  layer('apps/api/src/modules/*/application/**', ['fastify', '@fastify/*', 'pg', 'kysely', 'kysely/*', '**/http/**', '**/infrastructure/**', '**/db/**'], 'Сценарии не знают ни HTTP, ни SQL: объявите порт'),
  layer('apps/api/src/**/http/**', ['pg', 'kysely', 'kysely/*', '**/infrastructure/**', '**/db/**'], 'HTTP-слой обращается к данным только через сценарии'),
  layer('apps/api/src/{modules/*/infrastructure,platform/db}/**', ['fastify', '@fastify/*', '**/http/**'], 'Инфраструктура не знает о HTTP'),
);
