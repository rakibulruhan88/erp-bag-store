import { createCipheriv, createDecipheriv, createHmac, hkdfSync, randomBytes } from 'node:crypto';
import { Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import type { Env } from '../../config/env.js';

const VERSION = 'v1';

/**
 * Encrypts one field of personal data (AES-256-GCM) and makes a keyed hash
 * of it (HMAC-SHA-256) so a row can be found by the exact value without
 * storing it in the clear. Both keys are derived from DATA_ENCRYPTION_KEY.
 */
@Injectable()
export class FieldCipher {
  private readonly encryptionKey: Buffer;
  private readonly lookupKey: Buffer;

  constructor(config: ConfigService<Env, true>) {
    const secret = config.get('DATA_ENCRYPTION_KEY', { infer: true });
    this.encryptionKey = derive(secret, 'field-encryption');
    this.lookupKey = derive(secret, 'field-lookup');
  }

  encrypt(plain: string): string {
    const iv = randomBytes(12);
    const cipher = createCipheriv('aes-256-gcm', this.encryptionKey, iv);
    const body = Buffer.concat([cipher.update(plain, 'utf8'), cipher.final()]);
    const tag = cipher.getAuthTag();
    return `${VERSION}:${Buffer.concat([iv, tag, body]).toString('base64')}`;
  }

  decrypt(stored: string): string {
    const [version, payload] = stored.split(':');
    if (version !== VERSION || !payload) {
      throw new Error('Unknown encrypted field format');
    }
    const raw = Buffer.from(payload, 'base64');
    const decipher = createDecipheriv('aes-256-gcm', this.encryptionKey, raw.subarray(0, 12));
    decipher.setAuthTag(raw.subarray(12, 28));
    return Buffer.concat([decipher.update(raw.subarray(28)), decipher.final()]).toString('utf8');
  }

  /** The same value always gives the same hash; the value cannot be read back from it. */
  lookupHash(plain: string): string {
    return createHmac('sha256', this.lookupKey).update(plain, 'utf8').digest('hex');
  }
}

function derive(secret: string, purpose: string): Buffer {
  return Buffer.from(hkdfSync('sha256', secret, 'bag-erp', purpose, 32));
}
