import { hash, verify } from '@node-rs/argon2';

/**
 * Argon2id (the library's default algorithm) at OWASP's recommended minimum
 * for it: 19 MiB of memory, 2 passes, 1 thread. The parameters are stored in
 * each hash, so they can be raised later without invalidating old passwords.
 */
const ARGON2_OPTIONS = { memoryCost: 19_456, timeCost: 2, parallelism: 1 } as const;

export function hashPassword(password: string): Promise<string> {
  return hash(password, ARGON2_OPTIONS);
}

export function verifyPasswordHash(storedHash: string, password: string): Promise<boolean> {
  return verify(storedHash, password);
}
