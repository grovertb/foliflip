// Where the enlarged book lies. Pure functions, that also run on the UI thread.
import { isRight, pagesOf, type Layout } from './layout.ts';

export const MAX = 4; // times the size of the page
export const DOUBLE = 2.5; // what a double tap and the button give
const SHARP = 1.5; // from here on, the page gets its sharpest image

/** Scale and offset: a point p of the stage is shown at p * scale + [x, y]. */
export type Lens = readonly [scale: number, x: number, y: number];
export const HOME: Lens = [1, 0, 0];

export interface Room {
  width: number;
  height: number;
}

/** What holds the book: the fingers of a pinch, or the one that moves it. */
export interface Grip {
  by: 'pinch' | 'pan';
  pointers: number;
  /** Scale of the lens for each unit of the pinch, and the point of the stage that goes with the fingers. */
  ratio: number;
  px: number;
  py: number;
  /** Where the fingers were in the last event, and the lens before it. */
  x: number;
  y: number;
  before: Lens;
}

export function between(v: number, a: number, b: number) {
  'worklet';
  return Math.max(a, Math.min(b, v));
}

/** Scales keeping what is under a point where it is. */
export function around([s, x, y]: Lens, cx: number, cy: number, scale: number): Lens {
  'worklet';
  return [scale, cx - ((cx - x) / s) * scale, cy - ((cy - y) / s) * scale];
}

/** Where the lens may rest: the pages fill the stage, or stay centered in it. The visible pages are always centered at normal size. */
export function bound(L: Layout, pos: number, room: Room, [scale, x, y]: Lens): Lens {
  'worklet';
  const pages = pagesOf(L, pos).length;
  if (scale === 1 || !pages) return HOME;
  const axis = (view: number, size: number, t: number) => {
    const middle = (view * (1 - scale)) / 2;
    const free = Math.max(0, (size * scale - view) / 2);
    return between(t, middle - free, middle + free);
  };
  return [scale, axis(room.width, pages * L.W, x), axis(room.height, L.H, y)];
}

/** The page in the middle of the stage, if it is large enough to need its sharpest image. */
export function sharpPage(L: Layout, pos: number, room: Room, [scale, x]: Lens): number | null {
  'worklet';
  if (scale <= SHARP) return null;
  const pages = pagesOf(L, pos);
  const right = (room.width / 2 - x) / scale > room.width / 2;
  return (pages.length > 1 && isRight(L, pages[0]!) !== right ? pages[1] : pages[0]) ?? null;
}

/** What is in the middle of the stage, measured from the middle of the book in heights of a page. */
export function spotOf(L: Layout, room: Room, [s, x, y]: Lens): readonly [number, number] {
  'worklet';
  const cx = room.width / 2;
  const cy = room.height / 2;
  const H = L.H || 1; // without room there is no page
  return [((cx - x) / s - cx) / H, ((cy - y) / s - cy) / H];
}

/** The lens that puts that spot in the middle, in a stage of another size. */
export function lensAt(L: Layout, room: Room, [sx, sy]: readonly [number, number], scale: number): Lens {
  'worklet';
  const cx = room.width / 2;
  const cy = room.height / 2;
  return [scale, cx - (cx + sx * L.H) * scale, cy - (cy + sy * L.H) * scale];
}

/** What the buttons do: 1 enlarges and -1 reduces. */
export function stepScale(scale: number, way: 1 | -1) {
  'worklet';
  if (way > 0) return scale < DOUBLE ? DOUBLE : MAX;
  return scale > DOUBLE ? DOUBLE : 1;
}

export function gripOf(lens: Lens, by: Grip['by'], pointers: number, x: number, y: number, scale: number): Grip {
  'worklet';
  const [s, left, top] = lens;
  return { by, pointers, ratio: s / scale, px: (x - left) / s, py: (y - top) / s, x, y, before: lens };
}

/** Two fingers scale and move, a little beyond the limits. One moves the enlarged book up to its edges. */
export function follow(L: Layout, pos: number, room: Room, lens: Lens, g: Grip, x: number, y: number, scale: number): Lens {
  'worklet';
  if (g.pointers > 1) {
    const s = between(g.ratio * scale, 0.8, MAX * 1.2);
    return [s, x - g.px * s, y - g.py * s];
  }
  const [s, left, top] = lens;
  if (s <= 1) return lens;
  const to: Lens = [s, x - g.px * s, y - g.py * s];
  const [, bx, by] = bound(L, pos, room, to);
  // A pinch may have left it past an edge: from there it only comes back, without a jump.
  return [s, between(to[1], Math.min(bx, left), Math.max(bx, left)), between(to[2], Math.min(by, top), Math.max(by, top))];
}

export interface Touch {
  x: number;
  y: number;
  time: number;
}

/** Whether a finger that went down and up only tapped. */
export const isTap = (down: Touch, up: Touch) => up.time - down.time < 300 && Math.hypot(up.x - down.x, up.y - down.y) <= 10;
/** Whether two taps are a double one. */
export const isDouble = (last: Touch, tap: Touch) => tap.time - last.time < 350 && Math.hypot(tap.x - last.x, tap.y - last.y) < 40;
