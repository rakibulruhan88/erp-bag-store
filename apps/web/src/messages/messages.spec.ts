import { LOCALES } from '@bag-erp/shared';
import { describe, expect, it } from 'vitest';
import bn from './bn.json';
import en from './en.json';

const catalogs: Record<string, unknown> = { bn, en };

function keysOf(value: unknown, prefix = ''): string[] {
  if (typeof value !== 'object' || value === null) {
    return [prefix];
  }
  return Object.entries(value).flatMap(([key, child]) =>
    keysOf(child, prefix ? `${prefix}.${key}` : key),
  );
}

function placeholdersOf(message: string): string[] {
  return [...message.matchAll(/\{(\w+)/g)].map((match) => match[1] ?? '').sort();
}

function lookup(catalog: unknown, key: string): unknown {
  return key
    .split('.')
    .reduce<unknown>((node, part) => (node as Record<string, unknown>)[part], catalog);
}

describe('message catalogs', () => {
  it('exist for every supported language', () => {
    expect(Object.keys(catalogs).sort()).toEqual([...LOCALES].sort());
  });

  it('contain exactly the same keys', () => {
    expect(keysOf(bn).sort()).toEqual(keysOf(en).sort());
  });

  it('use the same placeholders in each language', () => {
    for (const key of keysOf(en)) {
      expect(placeholdersOf(String(lookup(bn, key))), key).toEqual(
        placeholdersOf(String(lookup(en, key))),
      );
    }
  });

  it('have no empty message', () => {
    for (const [locale, catalog] of Object.entries(catalogs)) {
      for (const key of keysOf(catalog)) {
        expect(String(lookup(catalog, key)).trim(), `${locale}:${key}`).not.toBe('');
      }
    }
  });
});
