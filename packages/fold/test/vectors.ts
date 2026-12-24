// Writes vectors/fold.json: the cases every port of the geometry must reproduce.
import { writeFileSync } from 'node:fs';
import { fold, spring } from '../src/index.ts';

let seed = 20261223;
const rnd = () => (seed = (Math.imul(seed, 1103515245) + 12345) >>> 0) / 4294967296;
// JSON has no NaN or Infinity, so they travel as text.
const text = (v: number) => (Number.isFinite(v) ? v : String(v));

const cases: unknown[] = [];
const add = (W: number, H: number, gy: number, x: number, y: number, dir: 1 | -1) =>
  cases.push({ in: [W, H, gy, text(x), text(y), dir], out: fold(W, H, gy, x, y, dir) });

for (const [W, H] of [[360, 509], [768, 1024], [400, 560]])
  for (const g of [0, 0.5, 1])
    for (const d of [1, -1] as const) {
      for (const [x, y] of [[1, g], [-1, g], [0, g], [0.5, 0.5], [0, 1 - g], [-20, 1 - g], [0.33, g], [0, -5], [0.999, g]])
        add(W, H, g * H, x * W * d, y * H, d);
      add(W, H, g * H, NaN, 0, d);
      add(W, H, g * H, 0, Infinity, d);
      add(W, H, g * H, -Infinity, NaN, d);
    }
for (let i = 0; i < 1000; i++) {
  const W = 200 + rnd() * 900, H = 200 + rnd() * 1300, r = rnd();
  add(W, H, r < 0.4 ? 0 : r < 0.8 ? H : rnd() * H, (rnd() * 3 - 1.5) * W, (rnd() * 2 - 0.5) * H, rnd() < 0.5 ? 1 : -1);
}
const springs: unknown[] = [];
for (let i = 0; i < 200; i++) {
  const a = [rnd() * 800 - 400, rnd() < 0.5 ? 400 : -400, rnd() * 6000 - 3000, 8 + rnd() * 12, rnd() < 0.5 ? 1 : 0.6 + rnd() * 0.39, rnd()] as const;
  springs.push({ in: a, out: spring(...a) });
}
writeFileSync(new URL('../../../vectors/fold.json', import.meta.url), JSON.stringify({ format: 1, cases, springs }) + '\n');
console.log(`${cases.length} fold cases, ${springs.length} springs`);
