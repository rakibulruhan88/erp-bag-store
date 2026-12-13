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

/**
 * The names a message expects, e.g. `count` in `{count, plural, one {# day} other {# days}}`.
 * Only braces at the top level name an argument: the ones nested inside a
 * plural hold translated text, which rightly differs between languages.
 */
function placeholdersOf(message: string): string[] {
  const names = new Set<string>();
  let depth = 0;
  for (let index = 0; index < message.length; index += 1) {
    const char = message[index];
    if (char === '{') {
      if (depth === 0) {
        const name = /^\s*(\w+)/.exec(message.slice(index + 1))?.[1];
        if (name) {
          names.add(name);
        }
      }
      depth += 1;
    } else if (char === '}') {
      depth -= 1;
    }
  }
  return [...names].sort();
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
