import { describe, expect, it } from 'vitest';
import { belongsToSearch, type FocusPlace, type KeyPress } from './scan-focus';

const onButton: FocusPlace = { typing: false, overlayOpen: false };
const press = (key: string, extra: Partial<KeyPress> = {}): KeyPress => ({
  key,
  ctrlKey: false,
  metaKey: false,
  altKey: false,
  ...extra,
});

describe('belongsToSearch', () => {
  it('sends a scanned character to the search box when a button has focus', () => {
    expect(belongsToSearch(press('8'), onButton)).toBe(true);
    expect(belongsToSearch(press('P'), onButton)).toBe(true);
    expect(belongsToSearch(press('-'), onButton)).toBe(true);
  });

  it('leaves typing in another field alone', () => {
    expect(belongsToSearch(press('5'), { typing: true, overlayOpen: false })).toBe(false);
  });

  it('leaves keys to an open dialog or menu', () => {
    expect(belongsToSearch(press('5'), { typing: false, overlayOpen: true })).toBe(false);
  });

  it('ignores shortcuts, named keys, space and composing input', () => {
    expect(belongsToSearch(press('p', { ctrlKey: true }), onButton)).toBe(false);
    expect(belongsToSearch(press('k', { metaKey: true }), onButton)).toBe(false);
    expect(belongsToSearch(press('a', { altKey: true }), onButton)).toBe(false);
    expect(belongsToSearch(press('Enter'), onButton)).toBe(false);
    expect(belongsToSearch(press('Tab'), onButton)).toBe(false);
    expect(belongsToSearch(press('F2'), onButton)).toBe(false);
    expect(belongsToSearch(press(' '), onButton)).toBe(false);
    expect(belongsToSearch(press('ক', { isComposing: true }), onButton)).toBe(false);
  });
});
