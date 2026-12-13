import type { ConfigService } from '@nestjs/config';
import { describe, expect, it } from 'vitest';
import type { Env } from '../../config/env.js';
import { FieldCipher } from './field-cipher.js';

const configWith = (key: string) => ({ get: () => key }) as unknown as ConfigService<Env, true>;

describe('FieldCipher', () => {
  const cipher = new FieldCipher(configWith('test-key-test-key-test-key-test-key'));

  it('reads back what it wrote, differently each time', () => {
    const first = cipher.encrypt('01712345678');
    const second = cipher.encrypt('01712345678');
    expect(first).not.toBe(second);
    expect(first).not.toContain('01712345678');
    expect(cipher.decrypt(first)).toBe('01712345678');
    expect(cipher.decrypt(second)).toBe('01712345678');
  });

  it('gives the same lookup hash for the same value only', () => {
    expect(cipher.lookupHash('01712345678')).toBe(cipher.lookupHash('01712345678'));
    expect(cipher.lookupHash('01712345678')).not.toBe(cipher.lookupHash('01712345679'));
  });

  it('refuses a value changed after it was written', () => {
    const stored = cipher.encrypt('01712345678');
    const raw = Buffer.from(stored.slice(3), 'base64');
    raw[raw.length - 1] = (raw[raw.length - 1] ?? 0) ^ 1;
    expect(() => cipher.decrypt(`v1:${raw.toString('base64')}`)).toThrow();
  });

  it('cannot read what another key wrote', () => {
    const other = new FieldCipher(configWith('another-key-another-key-another-key'));
    expect(() => other.decrypt(cipher.encrypt('01712345678'))).toThrow();
  });
});
