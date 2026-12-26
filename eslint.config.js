import js from '@eslint/js';
import vue from 'eslint-plugin-vue';
import globals from 'globals';
import ts from 'typescript-eslint';

export default ts.config(
  { ignores: ['**/dist', '**/node_modules', '**/.wrangler', 'test-results', 'playwright-report'] },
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
  { files: ['scripts/**'], languageOptions: { globals: { ...globals.node, ...globals.browser } } },
);
