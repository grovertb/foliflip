import { describe, expect, it } from 'vitest';
import { cornerAt, gripY, stepOf, turns } from '../src/gesture.ts';
import type { Layout } from '../src/layout.ts';

const single: Layout = { W: 300, H: 420, double: false, side: 1, lead: 1, count: 8 };
const double: Layout = { ...single, double: true };
const rtl = { ...single, side: -1 as const };

describe('cornerAt', () => {
  it('finds the corners that can turn', () => {
    expect(cornerAt(single, 2, 290, 10)).toBe(1);
    expect(cornerAt(single, 2, 290, 200)).toBe(0);
    expect(cornerAt(single, 7, 290, 410)).toBe(0); // the last page
    expect(cornerAt(double, 1, 590, 410)).toBe(1);
    expect(cornerAt(double, 1, 10, 410)).toBe(-1);
    expect(cornerAt(double, 0, 10, 410)).toBe(0);
  });
  it('has none next to the spine of a single page', () => {
    expect(cornerAt(single, 2, 10, 10)).toBe(0);
    expect(cornerAt(rtl, 2, 290, 10)).toBe(0);
    expect(cornerAt(rtl, 2, 10, 10)).toBe(-1);
  });
});

describe('stepOf', () => {
  it('follows the finger to the sides', () => {
    expect(stepOf(single, 0, -9, 2)).toBe(1);
    expect(stepOf(single, 0, 9, 2)).toBe(-1);
    expect(stepOf(rtl, 0, 9, 2)).toBe(1);
    expect(stepOf(single, 1, 9, 2)).toBe(-1); // also from a corner
  });
  it('lifts the corner of a pair in any direction', () => {
    expect(stepOf(double, 1, 9, 2)).toBe(1);
    expect(stepOf(double, -1, -9, 2)).toBe(-1);
  });
  it('goes up or down only from a corner, and later', () => {
    expect(stepOf(single, 0, 2, -40)).toBe(0);
    expect(stepOf(single, 1, 2, -12)).toBe(0);
    expect(stepOf(single, 1, 2, -17)).toBe(1);
  });
});

it('grabs a corner from the top and the bottom, and the edge from the middle', () => {
  expect([100, 200, 400].map((y) => gripY(420, y))).toEqual([0, 200, 420]);
});

describe('turns', () => {
  const drag = { to: -1, dx: 0, vx: 0, reach: 0, caught: false };
  it('asks a single page for 30 % of its width, counting the velocity', () => {
    expect(turns(single, { ...drag, dx: -89, reach: 200 })).toBe(false);
    expect(turns(single, { ...drag, dx: -90, reach: 200 })).toBe(true);
    expect(turns(single, { ...drag, dx: -30, vx: -400, reach: 200 })).toBe(true);
    expect(turns(single, { ...drag, dx: -150, vx: 600 })).toBe(false);
    expect(turns(single, { ...drag, to: 1, dx: 95 })).toBe(true);
  });
  it('asks a pair to cross the spine, and to move 15 %', () => {
    expect(turns(double, { ...drag, dx: -200, reach: 20 })).toBe(false);
    expect(turns(double, { ...drag, dx: -200, reach: -20 })).toBe(true);
    expect(turns(double, { ...drag, dx: -10, reach: -20 })).toBe(false); // a tap that trembles
  });
  it('looks at the paper when it was caught in the air', () => {
    expect(turns(single, { ...drag, caught: true, reach: 100 })).toBe(true);
    expect(turns(single, { ...drag, caught: true, reach: 110 })).toBe(false);
    expect(turns(double, { ...drag, caught: true, reach: 10 })).toBe(false);
  });
});
