import js from '@eslint/js';
import globals from 'globals';
import reactHooks from 'eslint-plugin-react-hooks';
import tseslint from 'typescript-eslint';

export default tseslint.config(
  { ignores: ['dist', 'dev-dist', 'coverage', 'node_modules'] },
  {
    extends: [js.configs.recommended, ...tseslint.configs.recommended],
    files: ['**/*.{ts,tsx}'],
    languageOptions: {
      ecmaVersion: 2022,
      globals: globals.browser,
    },
    plugins: {
      'react-hooks': reactHooks,
    },
    rules: {
      ...reactHooks.configs.recommended.rules,
      '@typescript-eslint/no-unused-vars': [
        'error',
        { argsIgnorePattern: '^_', varsIgnorePattern: '^_' },
      ],
    },
  },
  {
    files: ['src/engine/**/*.ts'],
    rules: {
      'no-restricted-imports': [
        'error',
        {
          patterns: [
            {
              group: ['react', 'react-dom', 'react/*', '../ui/*', '../renderer/*', '../persistence/*', '../audio/*'],
              message: 'src/engine/ must remain strictly pure with zero React, DOM, Renderer, Audio, or Persistence imports.',
            },
          ],
        },
      ],
      'no-restricted-globals': [
        'error',
        { name: 'window', message: 'DOM/window globals are forbidden in src/engine/.' },
        { name: 'document', message: 'DOM/document globals are forbidden in src/engine/.' },
        { name: 'indexedDB', message: 'IndexedDB is forbidden in src/engine/.' },
        { name: 'localStorage', message: 'localStorage is forbidden in src/engine/.' },
        { name: 'navigator', message: 'navigator is forbidden in src/engine/.' },
        { name: 'requestAnimationFrame', message: 'RAF is forbidden in src/engine/.' },
      ],
    },
  },
  {
    files: ['src/persistence/**/*.ts'],
    rules: {
      'no-restricted-imports': [
        'error',
        {
          patterns: [
            {
              group: ['react', 'react-dom', '../ui/*', '../renderer/*', '../audio/*', '../engine/tick', '../engine/reducer', '../engine/selectors'],
              message: 'src/persistence/ may only import types/config from src/engine/.',
            },
          ],
        },
      ],
    },
  },
);
