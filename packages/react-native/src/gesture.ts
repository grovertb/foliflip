// What a finger means. Pure functions, that also run on the UI thread.
import { canGo, type Layout } from './layout.ts';

export const FLICK = 0.15; // seconds of velocity added to the finger when it lets go

/** 1 for a right corner, -1 for a left one, 0 anywhere else or if there is no page to turn. `x` starts at the left of the book. */
export function cornerAt(L: Layout, pos: number, x: number, y: number): 1 | -1 | 0 {
  'worklet';
  const grip = Math.min(88, L.W * 0.3);
  if (y > grip && y < L.H - grip) return 0;
  const c = x > (L.double ? 2 : 1) * L.W - grip ? 1 : x < grip ? -1 : 0;
  // Alone, a page has no corners to lift next to the spine.
  return c && (L.double || c === L.side) && canGo(L, pos, c * L.side) ? c : 0;
}

/** Which way a finger that moved this much turns: 1, -1, or 0 while it does not say. */
export function stepOf(L: Layout, corner: 1 | -1 | 0, dx: number, dy: number): 1 | -1 | 0 {
  'worklet';
  const steep = Math.abs(dx) < Math.abs(dy) * 0.6;
  // Up or down, only a corner lifts, and it needs more distance.
  if (steep && (!corner || Math.hypot(dx, dy) < 16)) return 0;
  // Sideways, a single page goes where the finger goes, also from a corner.
  const way = (L.double || steep) && corner ? corner : dx < 0 ? 1 : -1;
  return (way * L.side) as 1 | -1;
}

/** Height where the sheet is grabbed: a corner, or the edge from the middle. */
export function gripY(H: number, y: number) {
  'worklet';
  return y < H * 0.3 ? 0 : y > H * 0.7 ? H : y;
}

interface Release {
  /** Side where the sheet lands if it turns: the sign of its end. */
  to: number;
  /** What the finger moved, and its velocity. */
  dx: number;
  vx: number;
  /** Where the paper goes from the spine, with its velocity already added. */
  reach: number;
  /** It was already in the air when the finger took it. */
  caught: boolean;
}

/** Whether the sheet turns when the finger lets go. The finger decides, not the paper, which lags behind. */
export function turns(L: Layout, { to, dx, vx, reach, caught }: Release) {
  'worklet';
  const far = caught || (dx + FLICK * vx) * to >= L.W * (L.double ? 0.15 : 0.3);
  // Alone, the page turns by how far the finger goes, wherever it starts.
  if (!L.double && !caught) return far;
  return far && reach * to > (L.double ? 0 : L.W * -0.35);
}
