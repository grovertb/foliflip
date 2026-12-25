import { describe, expect, it } from 'vitest';
import type { Layout } from '../src/layout.ts';
import { around, bound, follow, gripOf, isDouble, isTap, lensAt, sharpPage, spotOf, stepScale, type Lens } from '../src/lens.ts';

const single: Layout = { W: 300, H: 420, double: false, side: 1, lead: 1, count: 8 };
const double: Layout = { ...single, double: true };
const phone = { width: 348, height: 700 };
const wide = { width: 700, height: 440 };

describe('the lens', () => {
  it('keeps what is under the point', () => {
    const from: Lens = [2, -100, -50];
    const [s, x, y] = around(from, 80, 120, 3);
    expect([(80 - x) / s, (120 - y) / s]).toEqual([(80 + 100) / 2, (120 + 50) / 2]);
  });
  it('rests with the page filling the stage, or centered in it', () => {
    // 750 points of page in 348: the edges of the page are 24 points inside the stage.
    expect(bound(single, 0, phone, [2.5, 500, 0])[1]).toBe(-24 * 2.5);
    expect(bound(single, 0, phone, [2.5, -5000, 0])[1]).toBe(348 - 324 * 2.5);
    expect(bound(single, 0, phone, [1.5, 0, 300])[2]).toBe((700 * -0.5) / 2);
    expect(bound(single, 0, phone, [1, 30, 30])).toEqual([1, 0, 0]);
  });
  it('counts one page for a cover, that is centered, and two for a pair', () => {
    expect(bound(double, 0, wide, [3, 5000, 0])[1]).toBe(-200 * 3);
    expect(bound(double, 1, wide, [3, 5000, 0])[1]).toBe(-50 * 3);
  });
  it('sharpens the page in the middle, above 1.5 times', () => {
    expect(sharpPage(double, 1, wide, [1.5, 0, 0])).toBeNull();
    expect(sharpPage(double, 1, wide, [2, -100, 0])).toBe(1);
    expect(sharpPage(double, 1, wide, [2, -600, 0])).toBe(2);
    expect(sharpPage({ ...double, side: -1 }, 1, wide, [2, -100, 0])).toBe(2);
    expect(sharpPage(double, 0, wide, [2, -100, 0])).toBe(0);
  });
  it('finds the same spot in another size', () => {
    const lens: Lens = [2.5, -200, -300];
    const spot = spotOf(single, phone, lens);
    expect(lensAt(single, phone, spot, 2.5).map((v) => +v.toFixed(6))).toEqual(lens);
    const larger = { ...single, W: 600, H: 840 };
    const other = { width: 648, height: 900 };
    expect(spotOf(larger, other, lensAt(larger, other, spot, 2.5))[0]).toBeCloseTo(spot[0]);
  });
  it('goes by steps with the buttons', () => {
    expect([1, 2, 2.5, 4].map((s) => stepScale(s, 1))).toEqual([2.5, 2.5, 4, 4]);
    expect([1, 2, 2.5, 4].map((s) => stepScale(s, -1))).toEqual([1, 1, 1, 2.5]);
  });
});

describe('the fingers', () => {
  it('two may go a little beyond the limits', () => {
    const g = gripOf([1, 0, 0], 'pinch', 2, 100, 100, 1);
    expect(follow(single, 0, phone, [1, 0, 0], g, 100, 100, 9)[0]).toBeCloseTo(4.8);
    expect(follow(single, 0, phone, [1, 0, 0], g, 100, 100, 0.1)[0]).toBe(0.8);
  });
  it('one stops at the edges, and does nothing at the normal size', () => {
    const lens: Lens = [2.5, -200, -500];
    const g = gripOf(lens, 'pan', 1, 100, 100, 1);
    expect(follow(single, 0, phone, lens, g, 130, 90, 1)).toEqual([2.5, -170, -510]);
    expect(follow(single, 0, phone, lens, g, 900, 100, 1)[1]).toBe(-60);
    expect(follow(single, 0, phone, [1, 0, 0], gripOf([1, 0, 0], 'pan', 1, 0, 0, 1), 50, 50, 1)).toEqual([1, 0, 0]);
  });
  it('one that finds the page past an edge brings it back without a jump', () => {
    const lens: Lens = [2.5, 0, -500];
    const g = gripOf(lens, 'pinch', 1, 100, 100, 1);
    expect(follow(single, 0, phone, lens, g, 110, 100, 1)[1]).toBe(0);
    expect(follow(single, 0, phone, lens, g, 90, 100, 1)[1]).toBe(-10);
  });
  it('tells a tap from a swipe or a long press, and one tap from two', () => {
    const at = { x: 0, y: 0, time: 0 };
    expect([isTap(at, { x: 6, y: 6, time: 200 }), isTap(at, { x: 12, y: 0, time: 200 }), isTap(at, { ...at, time: 400 })]).toEqual([true, false, false]);
    expect([isDouble(at, { x: 30, y: 0, time: 300 }), isDouble(at, { x: 60, y: 0, time: 300 }), isDouble(at, { ...at, time: 400 })]).toEqual([true, false, false]);
  });
});
