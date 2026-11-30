import root from '../../eslint.config.js';

// apps/api owns this file. It extends the shared config with two relaxations that fit D1 usage:
//  - COUNT(*)/SUM() results are typed with sql<number> and are coerced defensively with Number().
export default [
  ...root,
  {
    files: ['**/*.ts'],
    rules: {
      '@typescript-eslint/no-unnecessary-type-conversion': 'off',
    },
  },
];
