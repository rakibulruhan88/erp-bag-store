import { HttpException } from '@nestjs/common';
import { assertNotFuture } from './supplier-payments.service.js';

describe('assertNotFuture', () => {
  // 02:30 on 15 December in Dhaka is still 14 December in UTC.
  const afterMidnightInDhaka = new Date('2026-12-14T20:30:00Z');
  // 23:30 on 15 December in Dhaka is 17:30 the same day in UTC.
  const lateEveningInDhaka = new Date('2026-12-15T17:30:00Z');

  it("accepts today's date just after midnight in Dhaka", () => {
    expect(() => assertNotFuture('2026-12-15', afterMidnightInDhaka)).not.toThrow();
    expect(() => assertNotFuture('2026-12-14', afterMidnightInDhaka)).not.toThrow();
  });

  it('refuses tomorrow, by the shop calendar', () => {
    expect(() => assertNotFuture('2026-12-16', afterMidnightInDhaka)).toThrow(HttpException);
    expect(() => assertNotFuture('2026-12-16', lateEveningInDhaka)).toThrow(HttpException);
  });

  it("accepts today's date late in the evening", () => {
    expect(() => assertNotFuture('2026-12-15', lateEveningInDhaka)).not.toThrow();
  });
});
