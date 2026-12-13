import { z } from 'zod';

const duration = z.string().regex(/^\d+(ms|s|m|h|d)$/, 'Use a duration such as 30m, 2h or 14d');

/**
 * Every environment variable the API reads. The application refuses to start
 * if one is missing or malformed, so a bad deployment fails at boot, not on
 * the first request.
 */
export const envSchema = z.object({
  NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
  API_HOST: z.string().min(1).default('127.0.0.1'),
  API_PORT: z.coerce.number().int().min(1).max(65535).default(4000),
  DATABASE_URL: z.url({ protocol: /^postgres(ql)?$/ }),

  /**
   * Which proxies may tell the API a visitor's address (X-Forwarded-For), in
   * Express's "trust proxy" form. Locally the web app proxies on the same
   * host (loopback). In the production Compose stack the reverse proxy and
   * the web server reach the API over Docker's private network, so it is
   * "loopback, uniquelocal". Never trust more: a visitor could then fake
   * their address and slip past the sign-in rate limit.
   */
  TRUST_PROXY: z
    .string()
    .regex(/^(loopback|uniquelocal|linklocal)(\s*,\s*(loopback|uniquelocal|linklocal))*$/)
    .default('loopback'),

  /** Where the web app is served. Its pages may sign in and send unsafe requests. */
  WEB_ORIGIN: z.url({ protocol: /^https?$/ }).default('http://localhost:3000'),

  /** Shown in authenticator apps next to the username. */
  APP_NAME: z.string().min(1).max(40).default('Bag Store ERP'),

  /**
   * Encrypts the two-factor secrets at rest. At least 32 random characters:
   * `openssl rand -base64 32`. Losing it means every user sets 2FA up again.
   */
  MFA_ENCRYPTION_KEY: z.string().min(32),

  /**
   * Encrypts personal data kept in the database, such as customers' phone
   * numbers, and keys the lookups on it. At least 32 random characters, e.g.
   * `openssl rand -base64 32`. Keep it with the backups: without it the
   * numbers cannot be read back. Never change it without re-encrypting.
   */
  DATA_ENCRYPTION_KEY: z.string().min(32),

  /**
   * Folder that holds uploaded pictures and videos. Keep it outside anything
   * a web server serves directly, and include it in backups.
   */
  MEDIA_DIR: z.string().min(1).default('storage/media'),

  /**
   * Run background jobs (the nightly stock check) in this process. Off in
   * tests; on a server with several API processes, on in one or all (the
   * queue makes sure each job runs once).
   */
  JOBS_ENABLED: z
    .enum(['true', 'false'])
    .default('true')
    .transform((value) => value === 'true'),
  /** The time zone the nightly jobs keep to. */
  JOBS_TIMEZONE: z.string().min(1).default('Asia/Dhaka'),

  /**
   * Requests one internet address may make per minute, on every route.
   * Shops in one market often share a connection, so this covers all their
   * counters together; sign-in and PIN checks have much stricter limits of
   * their own.
   */
  RATE_LIMIT_PER_MINUTE: z.coerce.number().int().min(60).max(100_000).default(1200),

  /** Signed out after this long without a request. */
  SESSION_IDLE_TTL: duration.default('2h'),
  /** Signed out after this long however active: about one working day. */
  SESSION_ABSOLUTE_TTL: duration.default('16h'),
});

export type Env = z.infer<typeof envSchema>;
