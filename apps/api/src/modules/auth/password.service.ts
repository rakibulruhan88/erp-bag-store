import { Injectable } from '@nestjs/common';
import { hashPassword, verifyPasswordHash } from './password-hashing.js';

@Injectable()
export class PasswordService {
  // Verified against when the account does not exist, so an unknown username
  // takes as long to reject as a wrong password and the two cannot be told apart.
  private readonly dummyHash = hashPassword('not-a-real-password');

  hash(password: string): Promise<string> {
    return hashPassword(password);
  }

  /** `false` for a wrong password and also when there is no stored hash. */
  async verify(password: string, storedHash: string | null | undefined): Promise<boolean> {
    if (!storedHash) {
      await verifyPasswordHash(await this.dummyHash, password);
      return false;
    }
    try {
      return await verifyPasswordHash(storedHash, password);
    } catch {
      // A malformed stored hash must fail closed, not crash the sign-in.
      return false;
    }
  }
}
