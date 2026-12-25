import { describe, expect, it } from 'vitest';
import { fold } from '../../fold/src/index.ts';
import { fitPage, jumpOf, pickImages } from '../src/images.ts';
import { spineX, type Layout } from '../src/layout.ts';
import { mul, type M } from '../src/matrix.ts';
import { atRest, cutOf, cutSize, placeOf, uncut } from '../src/pose.ts';

const single: Layout = { W: 300, H: 420, double: false, side: 1, lead: 1, count: 8 };
const double: Layout = { ...single, double: true };
const near = (a: M, b: M) => a.forEach((n, i) => expect(n).toBeCloseTo(b[i]!, 6));

describe('placeOf', () => {
  const places = (L: Layout, pages: number[], pos: number, to: number | null, flat = false) => pages.map((i) => placeOf(L, i, pos, to, flat));
  it('shows the open pages at rest', () => {
    expect(places(double, [1, 2, 3, 4, 5, 6], 2, null)).toEqual(['out', 'out', 'shown', 'shown', 'out', 'out']);
    expect(places(single, [1, 2, 3], 2, null)).toEqual(['out', 'shown', 'shown']);
  });
  it('gives every page its part in a turn', () => {
    expect(places(double, [1, 2, 3, 4, 5, 6], 1, 2)).toEqual(['shown', 'front', 'back', 'under', 'out', 'out']);
    expect(places(double, [1, 2, 3, 4], 2, 1)).toEqual(['under', 'back', 'front', 'shown']);
    expect(places(single, [2, 3, 6], 2, 6)).toEqual(['front', 'out', 'under']);
  });
  it('hides the back until the sheet lifts', () => expect(places(double, [3], 1, 2, true)).toEqual(['out']));
});

describe('the square that cuts', () => {
  it.each([[single, 1], [{ ...single, side: -1 as const }, -1], [double, 1], [double, -1]] as [Layout, 1 | -1][])('leaves every page where it lies: %o %i', (L, dir) => {
    const front = L.double ? (dir > 0 ? 2 : 1) : 2;
    const S = spineX(L);
    const left = dir > 0 ? S : S - L.W;
    for (const [gy, x, y] of [[420, 120, 300], [0, -200, 60], [210, 40, 230], [420, 290, 415]] as const) {
      const f = fold(L.W, L.H, gy, x * dir, y, dir);
      const cut = cutOf(L, f, dir);
      near(mul(cut.clip, atRest(L, front, cut.clip)), [1, 0, 0, 1, left, 0]);
      const [a, b, c, d, e, h] = f.back;
      near(mul(cut.clip, cut.back), [a, b, c, d, e + S, h]);

      // What the polygons keep is inside the square, and what they cut is outside.
      const inside = (px: number, py: number) => {
        const [m0, m1, m2, m3, m4, m5] = cut.clip;
        const u = m0 * (px - m4) + m1 * (py - m5);
        const v = m2 * (px - m4) + m3 * (py - m5);
        return u >= -1e-6 && u <= cutSize(L) + 1e-6 && v >= 0 && v <= cutSize(L);
      };
      for (let i = 0; i < f.frontClip.length; i += 2) expect(inside(f.frontClip[i]! + left, f.frontClip[i + 1]!)).toBe(true);
      for (let i = 0; i < f.backClip.length; i += 2) {
        const [u, v] = [f.backClip[i]!, f.backClip[i + 1]!];
        expect(inside(a * u + c * v + e + S, b * u + d * v + h)).toBe(true);
      }
      expect(inside(f.mx + S + f.nx, f.my + f.ny)).toBe(false);
    }
  });
  it('covers the whole book, or nothing', () => {
    near(mul(uncut(double, true), atRest(double, 2, uncut(double, true))), [1, 0, 0, 1, 300, 0]);
    const D = cutSize(double);
    expect(uncut(double, true).slice(4)).toEqual([600 - D, -D / 2]);
    expect(uncut(double, false)[4] + D).toBeLessThan(0); // its right side is left of the book
  });
});

describe('images', () => {
  const images = [{ width: 1080, src: 'b' }, { width: 320, src: 'a' }, { width: 1600, src: 'c' }, { width: 2160, src: 'z', use: 'zoom' as const }];
  const picked = (width: number) => pickImages(images, width).map((i) => i?.src);
  it('shows the small one, and the first that covers the width', () => {
    expect(picked(800)).toEqual(['a', 'b']);
    expect(picked(1081)).toEqual(['a', 'c']);
    expect(picked(5000)).toEqual(['a', 'c']);
    expect(picked(300)).toEqual(['a', undefined]);
    expect(pickImages(undefined, 300)).toEqual([null, null]);
  });
  it('centers a page with other proportions', () => {
    const page = (width: number, height: number) => ({ id: 'p', width, height });
    expect(fitPage(page(200, 100), page(100, 100))).toEqual({ wide: 1, tall: 0.5 });
    expect(fitPage(page(50, 100), page(100, 100))).toEqual({ wide: 0.5, tall: 1 });
  });
  it('knows the links that stay in the book', () => {
    expect([jumpOf('#p3'), jumpOf('https://a.b/#p3'), jumpOf(undefined)]).toEqual(['p3', null, null]);
  });
});
