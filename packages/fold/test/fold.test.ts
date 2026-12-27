import { readFileSync } from 'node:fs';
import * as fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { constrain } from '../src/constrain.ts';
import { fold, spring, type Fold } from '../src/index.ts';

const RUNS = 50_000;
const area = (p: number[]) => {
  let a = 0;
  for (let i = 0; i < p.length; i += 2) {
    const j = (i + 2) % p.length;
    a += p[i]! * p[j + 1]! - p[j]! * p[i + 1]!;
  }
  return Math.abs(a) / 2;
};
const apply = (m: number[], x: number, y: number) => [m[0]! * x + m[2]! * y + m[4]!, m[1]! * x + m[3]! * y + m[5]!] as const;
const reflect = (f: Fold, x: number, y: number) => {
  const k = 2 * ((x - f.mx) * f.nx + (y - f.my) * f.ny);
  return [x - k * f.nx, y - k * f.ny] as const;
};
// Plain comparisons: calling expect() hundreds of thousands of times is slow.
const check = (name: string, error: number, max: number) => {
  if (!(error <= max)) throw new Error(`${name}: ${error} > ${max}`);
};
const finite = (f: Fold) =>
  [f.px, f.py, f.t, f.mx, f.my, f.nx, f.ny, f.depth, ...f.frontClip, ...f.backClip, ...f.back].every(Number.isFinite);

function invariants(W: number, H: number, gy: number, x: number, y: number, dir: 1 | -1) {
  const f = fold(W, H, gy, x, y, dir);
  const S = W + H;
  if (!finite(f)) throw new Error(`not finite: ${JSON.stringify([W, H, gy, x, y, dir])}`);
  const r = reflect(f, W * dir, gy);
  check('grabbed point sits on the pointer', f.flat ? 0 : Math.hypot(r[0] - f.px, r[1] - f.py) / S, 1e-12);
  check('stretch from top of spine', Math.max(0, Math.hypot(f.px, f.py) - Math.hypot(W, gy)) / S, 1e-11);
  check('stretch from bottom of spine', Math.max(0, Math.hypot(f.px, f.py - H) - Math.hypot(W, H - gy)) / S, 1e-11);
  check('flat + lifted = sheet', Math.abs(area(f.frontClip) + area(f.backClip) - W * H) / (W * H), 1e-11);
  const [a, b, c, d] = f.back;
  check('back is a rotation', Math.abs(a * d - b * c - 1), 1e-12);
  const flap: number[] = [];
  for (let i = 0; i < f.backClip.length; i += 2) {
    const u = f.backClip[i]!, v = f.backClip[i + 1]!;
    const q = apply(f.back, u, v);
    const s = reflect(f, dir === 1 ? W - u : -u, v);
    check('matrix equals reflection', Math.hypot(q[0] - s[0], q[1] - s[1]) / S, 1e-12);
    flap.push(q[0], q[1]);
  }
  if (flap.length) check('flap keeps its area', Math.abs(area(flap) - area(f.backClip)) / (W * H), 1e-11);
  check('t below 0', -f.t, 1e-12);
  check('t above 1', f.t - 1, 1e-12);
  return f;
}

const num = (min: number, max: number) => fc.double({ min, max, noNaN: true });
const anyCase = fc.record({
  W: num(50, 4000), H: num(50, 4000), g: num(0, 1), x: num(-3, 3), y: num(-3, 3),
  dir: fc.constantFrom(1 as const, -1 as const),
});

describe('fold', () => {
  it('keeps every invariant, grabbing anywhere', () => {
    fc.assert(fc.property(anyCase, ({ W, H, g, x, y, dir }) => void invariants(W, H, g * H, x * W, y * H, dir)), { numRuns: RUNS });
  });
  it('keeps every invariant, grabbing a corner', () => {
    fc.assert(fc.property(anyCase, ({ W, H, g, x, y, dir }) => void invariants(W, H, g < 0.5 ? 0 : H, x * W, y * H, dir)), { numRuns: RUNS });
  });
  it('survives extreme sizes and pointers', () => {
    const odd = [0, -0, 1e-300, -1e-300, 1e-9, 0.5, 1, NaN, Infinity, -Infinity, 1e308, -1e308];
    for (const [W, H] of [[400, 560], [560, 400], [1, 1], [390, 844], [1e-3, 1e-3], [1e5, 1]] as const)
      for (const g of [0, 0.5, 1])
        for (const dir of [1, -1] as const)
          for (const x of [...odd, W, -W, W / 2, W - 1e-9, W + 1e-9, Math.sqrt(W * W + H * H)])
            for (const y of [...odd, H, -H, H / 2, g * H, g * H + 1e-9, g * H - 1e-9]) invariants(W, H, g * H, x, y, dir);
  });
  it('starts flat and ends fully turned', () => {
    for (const dir of [1, -1] as const)
      for (const gy of [0, 280, 560]) {
        const a = invariants(400, 560, gy, 400 * dir, gy, dir);
        const z = invariants(400, 560, gy, -400 * dir, gy, dir);
        expect([a.flat, a.backClip.length, area(a.frontClip), a.t]).toEqual([true, 0, 224000, 0]);
        expect([area(z.backClip), z.t]).toEqual([224000, 1]);
        expect(area(z.frontClip)).toBeLessThan(1e-9);
        const end = dir === 1 ? [1, 0, 0, 1, -400, 0] : [1, 0, 0, 1, 0, 0];
        z.back.forEach((v, i) => expect(Math.abs(v - end[i]!)).toBeLessThan(1e-12));
      }
  });
  it('mirrors forward and backward exactly', () => {
    fc.assert(fc.property(anyCase, ({ W, H, g, x, y }) => {
      const a = fold(W, H, g * H, x * W, y * H, 1);
      const b = fold(W, H, g * H, -x * W, y * H, -1);
      const v = fold(W, H, H - g * H, x * W, H - y * H, 1);
      check('forward/backward', Math.abs(a.px + b.px) + Math.abs(a.py - b.py) + Math.abs(a.back[1] + b.back[1]), 0);
      check('top/bottom', (Math.abs(a.px - v.px) + Math.abs(a.py - (H - v.py))) / (W + H), 1e-7);
      check('top/bottom area', Math.abs(area(a.frontClip) - area(v.frontClip)) / (W * H), 1e-6);
    }), { numRuns: RUNS });
  });
  it('never jumps: one pixel of pointer moves the paper one pixel at most', () => {
    fc.assert(fc.property(anyCase, num(-3, 3), num(-3, 3), ({ W, H, g, x, y }, x2, y2) => {
      const p = [x * W, y * H] as const, q = [x2 * W, y2 * H] as const;
      const P = constrain(W, H, g * H, ...p), Q = constrain(W, H, g * H, ...q);
      check('jump', Math.max(0, Math.hypot(P[0] - Q[0], P[1] - Q[1]) - Math.hypot(p[0] - q[0], p[1] - q[1])) / (W + H), 1e-6);
      check('not the closest point', Math.max(0, Math.hypot(P[0] - p[0], P[1] - p[1]) - Math.hypot(Q[0] - p[0], Q[1] - p[1])) / (W + H), 1e-6);
    }), { numRuns: RUNS });
  });
  it('ignores a pointer that is not finite', () => {
    for (const dir of [1, -1] as const)
      for (const [x, y] of [[NaN, 0], [0, NaN], [NaN, NaN], [Infinity, 0], [0, -Infinity]] as const)
        expect(fold(400, 560, 0, x, y, dir).flat).toBe(true);
  });
});

describe('spring', () => {
  it('starts where asked, arrives, and its velocity is its derivative', () => {
    for (const z of [0.7, 1])
      for (const v0 of [0, -3000, 3000]) {
        const at = (s: number) => spring(200, -400, v0, 12, z, s);
        expect(at(0)[0]).toBeCloseTo(200, 9);
        expect(at(0)[1]).toBeCloseTo(v0, 9);
        expect(Math.abs(at(1.5)[0] + 400)).toBeLessThan(0.01);
        for (const s of [0.05, 0.2, 0.6]) {
          const h = 1e-6;
          expect(Math.abs((at(s + h)[0] - at(s - h)[0]) / (2 * h) - at(s)[1]) / 3000).toBeLessThan(1e-6);
        }
      }
  });
});

describe('shared vectors', () => {
  const file = JSON.parse(readFileSync(new URL('../../../vectors/fold.json', import.meta.url), 'utf8'));
  const args = (list: (number | string)[]) => list.map(Number);
  // -0 becomes 0 in JSON, so both sides go through it.
  const plain = (v: unknown) => JSON.stringify(v);
  it('match vectors/fold.json', () => {
    expect(file.format).toBe(1);
    for (const c of file.cases) if (plain(fold(...(args(c.in) as Parameters<typeof fold>))) !== plain(c.out)) throw new Error(plain(c.in));
    for (const c of file.springs) {
      const got = spring(...(args(c.in) as Parameters<typeof spring>));
      got.forEach((v, i) => check('spring', Math.abs(v - c.out[i]), 1e-9 * Math.max(1, Math.abs(c.out[i]))));
    }
  });
});

describe('worklets', () => {
  it('every function carries its own directive', () => {
    const src = readFileSync(new URL('../src/index.ts', import.meta.url), 'utf8');
    const functions = src.match(/^export function /gm)!.length;
    expect(src.match(/\{\n {2}'worklet';/g)).toHaveLength(functions);
  });
});
