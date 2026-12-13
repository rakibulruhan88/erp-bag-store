/**
 * The database the e2e tests run against. They erase its tables, so it must
 * never be the development or production one: the name has to say "test" or
 * "ci", and anything else stops the run before a single query.
 */
const DEFAULT_URL = 'postgresql://bagerp:bagerp_dev_only@127.0.0.1:54329/bagerp_test?schema=public';

export function testDatabaseUrl(): string {
  const url = process.env.TEST_DATABASE_URL ?? DEFAULT_URL;
  const name = new URL(url).pathname.slice(1);
  if (!/(test|ci)/i.test(name)) {
    throw new Error(
      `Refusing to run tests against database "${name}": its name must contain "test" or "ci".`,
    );
  }
  return url;
}
