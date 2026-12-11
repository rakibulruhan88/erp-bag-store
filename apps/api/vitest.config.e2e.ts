import { defineConfig } from 'vitest/config';

export default defineConfig({
  resolve: { tsconfigPaths: true },
  test: {
    globals: true,
    root: './',
    // Tests replace the database; the URL only has to satisfy env validation.
    env: { DATABASE_URL: 'postgresql://test:test@127.0.0.1:5432/test' },
    include: ['test/**/*.e2e-spec.ts'],
  },
});
