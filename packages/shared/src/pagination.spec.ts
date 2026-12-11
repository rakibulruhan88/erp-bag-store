import { describe, expect, it } from 'vitest';
import { MAX_PAGE_SIZE, paginationQuerySchema, toOffset, toPage } from './pagination.js';

describe('paginationQuerySchema', () => {
  it('applies defaults when the query string is empty', () => {
    expect(paginationQuerySchema.parse({})).toEqual({ page: 1, pageSize: 25 });
  });

  it('coerces the strings a query string carries', () => {
    expect(paginationQuerySchema.parse({ page: '3', pageSize: '50' })).toEqual({
      page: 3,
      pageSize: 50,
    });
  });

  it('rejects a page size above the maximum', () => {
    expect(paginationQuerySchema.safeParse({ pageSize: MAX_PAGE_SIZE + 1 }).success).toBe(false);
  });

  it('rejects page zero', () => {
    expect(paginationQuerySchema.safeParse({ page: 0 }).success).toBe(false);
  });
});

describe('toOffset', () => {
  it('skips the rows of earlier pages', () => {
    expect(toOffset({ page: 3, pageSize: 20 })).toEqual({ skip: 40, take: 20 });
  });
});

describe('toPage', () => {
  it('rounds the page count up', () => {
    const page = toPage(['a', 'b'], 41, { page: 1, pageSize: 20 });
    expect(page.meta).toEqual({ page: 1, pageSize: 20, totalItems: 41, totalPages: 3 });
  });

  it('reports zero pages for an empty result', () => {
    expect(toPage([], 0, { page: 1, pageSize: 20 }).meta.totalPages).toBe(0);
  });
});
