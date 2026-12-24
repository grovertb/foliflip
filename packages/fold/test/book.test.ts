import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { BookError, parseBook, resolveUrl, safeHref } from '../src/book.ts';

const file = JSON.parse(readFileSync(new URL('../../../vectors/book.json', import.meta.url), 'utf8'));

describe('parseBook', () => {
  it('accepts the example of the schema, and fields it does not know', () => {
    const example = JSON.parse(readFileSync(new URL('../../../schema/example.json', import.meta.url), 'utf8'));
    expect(file.example).toEqual(example);
    expect(parseBook(example).pages).toHaveLength(3);
    expect(() => parseBook({ ...example, tomorrow: { a: 1 } })).not.toThrow();
  });
  it.each(file.invalid as { set: (string | number)[]; to: unknown; path: string }[])('says where it fails: $path = $to', ({ set, to, path }) => {
    const book = structuredClone(file.example);
    const key = set.at(-1)!;
    set.slice(0, -1).reduce((o, k) => o[k], book)[key] = to;
    let error: unknown;
    try {
      parseBook(book);
    } catch (e) {
      error = e;
    }
    expect(error).toBeInstanceOf(BookError);
    expect((error as BookError).path).toBe(path);
  });
  it('rejects what is not an object', () => {
    for (const v of [null, undefined, 'x', 3, []]) expect(() => parseBook(v)).toThrow(BookError);
  });
  it('asks for a newer viewer when the format is newer', () => {
    expect(() => parseBook({ ...file.example, format: 2 })).toThrow('newer version');
  });
});

describe('addresses', () => {
  it.each(file.urls as string[][])('%s from %s', (url, base, expected) => {
    expect(resolveUrl(url!, base)).toBe(expected);
    // The same answer as a browser.
    expect(new URL(url!, base).href.replace(/\/$/, '')).toBe(expected!.replace(/\/$/, ''));
  });
  it.each(file.looseUrls as string[][])('%s from a base without origin, %s', (url, base, expected) => {
    expect(resolveUrl(url!, base)).toBe(expected);
  });
  it('only lets through allowed links', () => {
    for (const link of file.links.allowed) expect(safeHref(link)).toBe(link);
    for (const link of file.links.rejected) expect(safeHref(link), JSON.stringify(link)).toBeNull();
  });
});
