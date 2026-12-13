import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { defineConfig } from 'vitest/config';
import { testDatabaseUrl } from './test/support/test-database.js';

export default defineConfig({
  resolve: { tsconfigPaths: true },
  test: {
    globals: true,
    root: './',
    include: ['test/**/*.e2e-spec.ts'],
    globalSetup: ['./test/support/global-setup.ts'],
    // One real database is shared, and each file empties it.
    fileParallelism: false,
    env: {
      DATABASE_URL: testDatabaseUrl(),
      MFA_ENCRYPTION_KEY: 'e2e-test-key-e2e-test-key-e2e-test-key',
      DATA_ENCRYPTION_KEY: 'e2e-data-key-e2e-data-key-e2e-data-key',
      // Uploads made by the tests stay out of the project folder.
      MEDIA_DIR: join(tmpdir(), 'bag-erp-e2e-media'),
      // The queue is tested on its own; other tests need no background work.
      JOBS_ENABLED: 'false',
    },
  },
});
