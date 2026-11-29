import { fileURLToPath } from 'node:url';
import js from '@eslint/js';
import svelte from 'eslint-plugin-svelte';
import ts from 'typescript-eslint';

export default [
  {
    linterOptions: {
      noInlineConfig: true,
      reportUnusedDisableDirectives: 'error',
    },
  },
  {
    ignores: [
      'node_modules',
      '.svelte-kit',
      'build',
      'playwright-report',
      'test-results',
    ],
  },
  js.configs.recommended,
  ...ts.configs.recommended,
  ...svelte.configs.recommended,
  {
    files: ['**/*.{ts,js,mjs,svelte}'],
    languageOptions: {
      parserOptions: {
        projectService: true,
        tsconfigRootDir: fileURLToPath(new URL('..', import.meta.url)),
        extraFileExtensions: ['.svelte'],
      },
    },
    rules: {
      ...ts.configs.recommendedTypeChecked.at(-1)?.rules,
      '@typescript-eslint/consistent-type-imports': 'error',
      '@typescript-eslint/no-non-null-assertion': 'error',
      '@typescript-eslint/no-unsafe-type-assertion': 'error',
      '@typescript-eslint/switch-exhaustiveness-check': 'error',
    },
  },
  {
    files: ['src/**/*.{ts,svelte,js}'],
    ignores: ['src/lib/server/configuration.ts'],
    rules: {
      'no-restricted-imports': [
        'error',
        {
          patterns: [
            {
              group: ['$app/env/*', '$env/**'],
              message:
                'Lee el entorno desde el módulo de configuración del servidor.',
            },
          ],
        },
      ],
    },
  },
  {
    files: ['**/*.svelte'],
    languageOptions: {
      parserOptions: { parser: ts.parser },
      globals: {
        fetch: 'readonly',
        HTMLDivElement: 'readonly',
        HTMLButtonElement: 'readonly',
        PointerEvent: 'readonly',
        KeyboardEvent: 'readonly',
        Node: 'readonly',
        document: 'readonly',
        window: 'readonly',
      },
    },
  },
];
