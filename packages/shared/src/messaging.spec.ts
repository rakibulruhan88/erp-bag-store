import { describe, expect, it } from 'vitest';
import {
  countSegments,
  isMaskingSender,
  renderSms,
  smsAmount,
  smsSettingsSchema,
  unknownVariables,
} from './messaging.js';

describe('renderSms', () => {
  it('fills variables, drops empty ones and tidies spacing', () => {
    expect(
      renderSms('Hi {name}, due Tk {due} . Call {shop_phone}.', { name: 'Karim', due: '500' }),
    ).toBe('Hi Karim, due Tk 500. Call.');
  });

  it('leaves unknown variables as typed', () => {
    expect(renderSms('Hi {nam}', { name: 'Karim' })).toBe('Hi {nam}');
    expect(unknownVariables('Hi {nam} {due}')).toEqual(['nam']);
  });
});

describe('countSegments', () => {
  it('counts plain text as 160 per SMS', () => {
    expect(countSegments('a'.repeat(160))).toMatchObject({ encoding: 'GSM', segments: 1 });
    expect(countSegments('a'.repeat(161))).toMatchObject({ segments: 2, perSegment: 153 });
  });

  it('counts the extension characters twice', () => {
    expect(countSegments('{}').characters).toBe(4);
  });

  it('counts Bangla as Unicode, 70 per SMS', () => {
    expect(countSegments('বাকি'.repeat(17))).toMatchObject({ encoding: 'UNICODE', segments: 1 });
    expect(countSegments('বাকি'.repeat(18))).toMatchObject({ segments: 2, perSegment: 67 });
  });
});

describe('sender IDs and amounts', () => {
  it('tells masking from non-masking', () => {
    expect(isMaskingSender('BagHouse')).toBe(true);
    expect(isMaskingSender('8809617123456')).toBe(false);
  });

  it('writes amounts the way an SMS reads', () => {
    expect(smsAmount('2450.00')).toBe('2,450');
    expect(smsAmount('1234567.50')).toBe('1,234,567.50');
    expect(smsAmount('80.00')).toBe('80');
  });

  it('refuses odd characters in a sender ID', () => {
    expect(
      smsSettingsSchema.safeParse({
        enabled: true,
        provider: 'alpha',
        senderId: 'Bag<b>',
        testMode: false,
      }).success,
    ).toBe(false);
  });
});
