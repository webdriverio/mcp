import { configDefaults, defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    environment: 'happy-dom',
    exclude: [...configDefaults.exclude, 'tests/e2e/**'],
    typecheck: {
      tsconfig: './tsconfig.test.json',
    },
  },
});
