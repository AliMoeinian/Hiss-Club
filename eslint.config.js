import parser from '@typescript-eslint/parser';
export default [
  {
    files: ['**/*.ts', '**/*.tsx'],
    languageOptions: { parser },
    rules: {
      'no-debugger': 'error',
      'no-dupe-keys': 'error',
      'no-unreachable': 'error',
      'no-fallthrough': 'error',
      'no-unsafe-finally': 'error',
      'no-constant-binary-expression': 'error',
      'no-async-promise-executor': 'error',
    },
  },
];
