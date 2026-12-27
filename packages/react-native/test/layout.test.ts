import { describe, expect, it } from 'vitest';
import { canGo, isRight, mountedPages, pageSize, pagesOf, rolesOf, shiftOf, spreadOf, zOf, type Layout } from '../src/layout.ts';

const single: Layout = { W: 300, H: 420, double: false, side: 1, lead: 1, count: 8 };
const double: Layout = { ...single, double: true };

describe('pageSize', () => {
  it('waits until there is a box', () => expect(pageSize(0, 0, 0.7, 'auto').W).toBe(0));
  it('keeps the proportion of the page', () => expect(pageSize(348, 2000, 0.5, 'auto')).toEqual({ W: 300, H: 600, double: false }));
  it('opens two pages only when they fit', () => {
    expect(pageSize(1200, 800, 0.7, 'auto').double).toBe(true);
    expect([723, 724].map((width) => pageSize(width, 500, 0.7, 'auto').double)).toEqual([false, true]); // as on the web
    expect(pageSize(900, 1200, 0.7, 'auto').double).toBe(false); // a tablet held upright
    expect(pageSize(1200, 800, 0.7, 'single').double).toBe(false);
    expect(pageSize(348, 700, 0.5, 'double')).toEqual({ W: 150, H: 300, double: true });
  });
});

describe('pairs', () => {
  const all = (L: Layout) => Array.from({ length: spreadOf(L, L.count - 1) + 1 }, (_, k) => pagesOf(L, k));
  it('leaves the cover alone', () => expect(all(double)).toEqual([[0], [1, 2], [3, 4], [5, 6], [7]]));
  it('starts with a pair without a cover', () => expect(all({ ...double, lead: 0 })).toEqual([[0, 1], [2, 3], [4, 5], [6, 7]]));
  it('puts the first page of a pair where reading starts', () => {
    expect([1, 2].map((i) => isRight(double, i))).toEqual([false, true]);
    expect([1, 2].map((i) => isRight({ ...double, side: -1 }, i))).toEqual([true, false]);
  });
  it('centers a page that is alone', () => {
    expect([0, 1, 4].map((k) => shiftOf(double, k))).toEqual([-150, 0, 150]);
    expect([0, 1, 4].map((k) => shiftOf({ ...double, side: -1 }, k))).toEqual([150, 0, -150]);
    expect(shiftOf(single, 0)).toBeCloseTo(0);
  });
  it('stops at both ends', () => {
    expect([canGo(double, 0, -1), canGo(double, 0, 1), canGo(double, 4, 1), canGo(single, 7, 1)]).toEqual([false, true, false, false]);
    expect(canGo({ ...single, count: 0 }, 0, 1)).toBe(false);
  });
});

describe('a turn', () => {
  it('has the next page on the back of the sheet', () => {
    expect(rolesOf(double, 1, 2)).toEqual({ front: 2, back: 3, under: 4, still: 1 });
    expect(rolesOf(double, 2, 1)).toEqual({ front: 3, back: 2, under: 1, still: 4 });
  });
  it('has plain paper when it is alone', () => {
    expect(rolesOf(single, 2, 3)).toEqual({ front: 2, back: null, under: 3, still: null });
    expect(rolesOf(single, 3, 2)).toEqual({ front: 2, back: null, under: 3, still: null });
  });
  it.each([single, double, { ...double, lead: 0 as const }, { ...double, count: 7 }])('stacks the back over the front, and both over the rest: %o', (L) => {
    const last = spreadOf(L, L.count - 1);
    for (let pos = 0; pos <= last; pos++)
      for (let to = 0; to <= last; to++) {
        if (to === pos) continue;
        const { front, back, under, still } = rolesOf(L, pos, to);
        const z = (i: number | null) => (i === null ? null : zOf(L, i, to > pos));
        expect(front).toBeTypeOf('number');
        if (L.double) expect(z(back)!).toBeGreaterThan(z(front)!);
        if (under !== null) expect(z(front)!).toBeGreaterThan(z(under)!);
        if (still !== null) expect(z(back)!).toBeGreaterThan(z(still)!);
        for (const i of [front, back, under, still]) if (i !== null) expect(z(i)!).toBeLessThan(3 * L.count); // the flap
      }
  });
});

describe('mountedPages', () => {
  it('keeps the neighbours, in reading order', () => {
    expect(mountedPages(single, 3, null)).toEqual([2, 3, 4]);
    expect(mountedPages(double, 2, null)).toEqual([1, 2, 3, 4, 5, 6]);
  });
  it('never has more than 6, also in a long jump', () => {
    const L = { ...double, count: 300 };
    for (let pos = 0; pos <= 150; pos++)
      for (const ahead of [null, 0, 75, 150]) {
        const list = mountedPages(L, pos, ahead);
        expect(list.length).toBeLessThanOrEqual(6);
        expect(new Set(list).size).toBe(list.length);
        for (const i of [...pagesOf(L, pos), ...(ahead === null ? [] : pagesOf(L, ahead))]) expect(list).toContain(i);
      }
  });
});
