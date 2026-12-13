import { execFileSync } from 'node:child_process';
import { testDatabaseUrl } from './test-database.js';

/** Brings the test database up to the current schema, once per test run. */
export default function setup(): void {
  execFileSync('pnpm', ['exec', 'prisma', 'migrate', 'deploy'], {
    env: { ...process.env, DATABASE_URL: testDatabaseUrl() },
    stdio: 'pipe',
  });
}
