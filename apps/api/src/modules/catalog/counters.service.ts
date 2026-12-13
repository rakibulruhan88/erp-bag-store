import { Injectable } from '@nestjs/common';
import type { Prisma } from '../../generated/prisma/client.js';

/**
 * Consecutive numbers for codes and document numbers. `next()` is one atomic
 * statement, so two requests can never be handed the same number. It runs
 * inside the caller's transaction: a rolled-back transaction gives its number
 * back, which keeps a series free of gaps.
 */
@Injectable()
export class CountersService {
  async next(key: string, tx: Prisma.TransactionClient): Promise<number> {
    const rows = await tx.$queryRaw<Array<{ value: number }>>`
      INSERT INTO counters (key, value) VALUES (${key}, 1)
      ON CONFLICT (key) DO UPDATE SET value = counters.value + 1
      RETURNING value`;
    const value = rows[0]?.value;
    if (value === undefined) {
      throw new Error(`Counter ${key} returned no value`);
    }
    return value;
  }

  /** `count` consecutive numbers at once; returns the first. */
  async take(key: string, count: number, tx: Prisma.TransactionClient): Promise<number> {
    const rows = await tx.$queryRaw<Array<{ value: number }>>`
      INSERT INTO counters (key, value) VALUES (${key}, ${count})
      ON CONFLICT (key) DO UPDATE SET value = counters.value + ${count}
      RETURNING value`;
    const last = rows[0]?.value;
    if (last === undefined) {
      throw new Error(`Counter ${key} returned no value`);
    }
    return last - count + 1;
  }
}
