import { randomInt } from 'node:crypto';

// No 0/O, 1/l/I: the password is read aloud or copied by hand to a new employee.
const ALPHABET = 'abcdefghjkmnpqrstuvwxyz23456789';
const GROUPS = 3;
const GROUP_LENGTH = 4;

/**
 * A one-time password such as `k7mq-x2hd-9fpw`: 12 random characters, about
 * 59 bits. It only has to survive until the first sign-in, when the user is
 * made to replace it.
 */
export function temporaryPassword(): string {
  return Array.from({ length: GROUPS }, () =>
    Array.from({ length: GROUP_LENGTH }, () => ALPHABET[randomInt(ALPHABET.length)]).join(''),
  ).join('-');
}
