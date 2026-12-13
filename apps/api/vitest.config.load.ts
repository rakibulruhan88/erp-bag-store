import { defineConfig } from 'vitest/config';
import e2e from './vitest.config.e2e.js';

// The load test: same database and settings as the e2e tests, run on its own.
export default defineConfig({
  ...e2e,
  test: { ...e2e.test, include: ['test/load/**/*.load-spec.ts'] },
});
