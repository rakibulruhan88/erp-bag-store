import { defineConfig } from 'vitest/config';

export default defineConfig({
  resolve: { tsconfigPaths: true },
  test: {
    globals: true,
    root: './',
    // Tests replace the database; the URL only has to satisfy env validation.
    env: {
      DATABASE_URL: 'postgresql://test:test@127.0.0.1:5432/test',
      MFA_ENCRYPTION_KEY: 'unit-test-key-unit-test-key-unit-test',
      DATA_ENCRYPTION_KEY: 'unit-data-key-unit-data-key-unit-data',
    },
    include: ['src/**/*.spec.ts'],
  },
});
