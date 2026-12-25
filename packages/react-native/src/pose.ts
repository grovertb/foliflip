// Where every view goes in a frame. Pure functions, that also run on the UI thread.
import type { Fold } from '@foliflip/fold';
import { isRight, pagesOf, rolesOf, spineX, type Layout } from './layout.ts';
import { invert, mul, type M } from './matrix.ts';

/** What a page does now. Uncovered pages need no cut; the ones that are out wait out of sight. */
export type Place = 'front' | 'back' | 'under' | 'shown' | 'out';

/** `to` is the position the turn leads to, or null at rest. */
export function placeOf(L: Layout, i: number, pos: number, to: number | null, flat: boolean): Place {
  'worklet';
  // At rest a single page already has the next one below, so it is painted before the turn.
  if (to === null) return pagesOf(L, pos).includes(i) || (!L.double && i > pos) ? 'shown' : 'out';
  const { front, back, under, still } = rolesOf(L, pos, to);
  if (i === front) return 'front';
  if (i === back) return flat ? 'out' : 'back';
  return i === under ? 'under' : i === still ? 'shown' : 'out';
}

/** Side of the big square that cuts the pages: it reaches from the fold line past any corner. */
export function cutSize(L: Layout) {
  'worklet';
  return 2 * (L.W + L.H);
}

/** The square with its right side on a line, given by a point and its normal. */
function square(L: Layout, nx: number, ny: number, x: number, y: number): M {
  'worklet';
  const D = cutSize(L);
  return mul([nx, ny, -ny, nx, x, y], [1, 0, 0, 1, -D, -D / 2]);
}

/** The square around the whole book, or out of sight. */
export function uncut(L: Layout, visible: boolean): M {
  'worklet';
  return square(L, 1, 0, visible ? (L.double ? 2 : 1) * L.W : -cutSize(L), 0);
}

/** A page inside its square, where it lies at rest. */
export function atRest(L: Layout, i: number, clip: M): M {
  'worklet';
  return mul(invert(clip), [1, 0, 0, 1, L.double && isRight(L, i) ? L.W : 0, 0]);
}

/** The square, the back page and the shades of a sheet in the air. One square cuts both faces. */
export function cutOf(L: Layout, f: Fold, dir: 1 | -1) {
  'worklet';
  const S = spineX(L);
  const clip = square(L, f.nx, f.ny, f.mx + S, f.my);
  const [a, b, c, d, e, h] = f.back;
  // The strips keep their gradient; only their place and width change.
  const wide = 0.25 + 0.75 * Math.min(1, f.depth / L.W);
  const up: M = [1, 0, 0, 1, 0, -(L.W + L.H)];
  const left = f.nx * wide;
  const top = f.ny * wide;
  return {
    clip,
    back: mul(invert(clip), [a, b, c, d, e + S, h]),
    /** On the back of the sheet. */
    over: mul(mul(invert(f.back), [-left, -top, f.ny, -f.nx, f.mx, f.my]), up),
    /** On the page below, that lies on the side the sheet leaves. */
    under: mul([left, top, -f.ny, f.nx, f.mx + (dir > 0 ? 0 : L.W), f.my], up),
    shade: Math.min(1, 4 * f.t * (1 - f.t) + 0.15),
    /** Alone, the sheet leaves past the spine: it fades instead of waiting there until it lands. */
    fade: L.double ? 1 : Math.max(0, Math.min(1, (1 - f.t) / 0.3)),
  };
}
export type Cut = ReturnType<typeof cutOf>;
