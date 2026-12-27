import { useMemo } from 'react';
import { useSharedValue, type SharedValue } from 'react-native-reanimated';
import { scheduleOnRN } from 'react-native-worklets';
import { spreadOf, type Layout } from './layout.ts';
import { around, between, bound, DOUBLE, follow, gripOf, HOME, lensAt, MAX, sharpPage, spotOf, stepScale, type Grip, type Lens, type Room } from './lens.ts';

// Same values as the web viewer.
const GLIDE = 0.26; // seconds
const INERTIA = 0.18; // seconds of velocity added to the finger when it lets go

/** What React hears about. Always the same functions. */
export interface ZoomEvents {
  /** The scale it goes to. */
  aim: (scale: number) => void;
  /** It rests, and this page needs its sharpest image. */
  sharpen: (page: number | null) => void;
}

interface State {
  layout: SharedValue<Layout>;
  index: SharedValue<number>;
  turning: SharedValue<boolean>;
  calm: SharedValue<boolean>;
}

/** The enlarged book, on the UI thread. */
export function useZoom({ layout, index, turning, calm }: State, on: ZoomEvents) {
  const lens = useSharedValue(HOME);
  /** Where the lens is going, or where it rests. */
  const goal = useSharedValue(HOME);
  const room = useSharedValue<Room>({ width: 0, height: 0 });
  const spot = useSharedValue<readonly [number, number]>([0, 0]);
  const grip = useSharedValue<Grip | null>(null);
  const run = useSharedValue(0);
  const touched = useSharedValue(0);

  const actions = useMemo(() => {
    const { aim, sharpen } = on;
    const pos = () => {
      'worklet';
      return spreadOf(layout.value, index.value);
    };

    const rest = () => {
      'worklet';
      spot.value = spotOf(layout.value, room.value, lens.value);
      // The page that a sheet leads to is asked for when it lands.
      scheduleOnRN(sharpen, turning.value ? null : sharpPage(layout.value, pos(), room.value, lens.value));
    };

    const put = (to: Lens) => {
      'worklet';
      run.value += 1; // stops the glide
      goal.value = to;
      lens.value = to;
      scheduleOnRN(aim, to[0]);
      rest();
    };

    const glide = (wanted: Lens, seconds: number) => {
      'worklet';
      const to = bound(layout.value, pos(), room.value, wanted);
      const from = lens.value;
      if (calm.value || from.every((v, i) => Math.abs(v - to[i]!) < 0.01)) {
        put(to);
        return;
      }
      goal.value = to;
      scheduleOnRN(aim, to[0]);
      run.value += 1;
      const id = run.value;
      let begun = 0;
      const tick = (now: number) => {
        if (run.value !== id) return;
        begun = begun || now;
        const u = Math.min(1, (now - begun) / 1000 / seconds);
        const k = 1 - (1 - u) ** 4;
        lens.value = u < 1 ? [from[0] + (to[0] - from[0]) * k, from[1] + (to[1] - from[1]) * k, from[2] + (to[2] - from[2]) * k] : to;
        if (u < 1) requestAnimationFrame(tick);
        else rest();
      };
      requestAnimationFrame(tick);
    };

    const scaleTo = (scale: number, x: number, y: number, from?: Lens) => {
      'worklet';
      if (!layout.value.W) return;
      grip.value = null; // the fingers that are down no longer count
      // Not a default value: old plugins of Worklets read those before what they capture.
      glide(around(from ?? lens.value, x, y, scale), GLIDE);
    };
    const step = (way: 1 | -1) => {
      'worklet';
      // From where the book is going, so that two quick taps count as two.
      scaleTo(stepScale(goal.value[0], way), room.value.width / 2, room.value.height / 2, grip.value ? lens.value : goal.value);
    };
    const toggle = (x: number, y: number) => {
      'worklet';
      scaleTo(goal.value[0] > 1 ? 1 : DOUBLE, x, y);
    };

    /** Another page is coming: back to the normal size. */
    const reset = (animate: boolean) => {
      'worklet';
      if (goal.value[0] === 1 && !grip.value) return;
      if (animate) {
        scaleTo(1, 0, 0);
        return;
      }
      grip.value = null;
      put(HOME);
    };

    /** A sheet has landed. If the book was enlarged in the meantime, it stays so. */
    const landed = () => {
      'worklet';
      const from = goal.value;
      if (grip.value || from[0] === 1) return;
      const to = bound(layout.value, pos(), room.value, from);
      if (to.some((v, i) => v !== from[i])) put(to);
      // If it still moves, it will ask for the page when it stops.
      else if (lens.value.every((v, i) => v === from[i])) rest();
    };

    /** The same spot stays in the middle, if the open pages are the same. */
    const resize = (next: Room, same: boolean) => {
      'worklet';
      room.value = next;
      const scale = goal.value[0];
      if (grip.value || (scale === 1 && lens.value[0] === 1)) return;
      put(same ? bound(layout.value, pos(), next, lensAt(layout.value, next, spot.value, scale)) : HOME);
    };

    /** Where a finger that comes to turn a page is on the book at its normal size, or null if it is not for that. */
    const normal = (x: number, y: number) => {
      'worklet';
      if (goal.value[0] !== 1 || grip.value) return null;
      const [s, left, top] = lens.value;
      if (s === 1) return [x, y] as const;
      // On its way back, it gets there at once.
      const { W, H, double } = layout.value;
      const mx = (room.value.width - W * (double ? 2 : 1)) / 2;
      const my = (room.value.height - H) / 2;
      put(HOME);
      return [(mx + x) * s + left - mx, (my + y) * s + top - my] as const;
    };

    /** A finger is down: what was still moving stops there. */
    const touch = () => {
      'worklet';
      if (grip.value) return; // another finger already holds the book
      // On its way back to 1, it gets there at once.
      if (goal.value[0] === 1) put(HOME);
      else run.value += 1;
      touched.value = run.value;
    };

    const take = (by: Grip['by'], pointers: number, x: number, y: number, scale: number) => {
      'worklet';
      if (by === 'pan' && grip.value?.by === 'pinch') return;
      run.value += 1;
      grip.value = gripOf(lens.value, by, pointers, x, y, scale);
    };

    const move = (by: Grip['by'], pointers: number, x: number, y: number, scale: number) => {
      'worklet';
      const g = grip.value;
      if (g?.by !== by) return;
      if (pointers !== g.pointers) {
        // On Android with Gesture Handler 2, the last event of two fingers already has the place of the one that stays.
        if (pointers < g.pointers && Math.hypot(x - g.x, y - g.y) < 12) lens.value = g.before;
        take(by, pointers, x, y, scale);
        return;
      }
      grip.value = { ...g, x, y, before: lens.value };
      lens.value = follow(layout.value, pos(), room.value, lens.value, g, x, y, scale);
      if (by === 'pinch') goal.value = lens.value;
    };

    const settle = (vx: number, vy: number) => {
      'worklet';
      grip.value = null;
      // One finger never changes the scale: if it stopped the book on its way to one, that one still comes.
      const s = goal.value[0];
      const [scale, x, y] = around(lens.value, room.value.width / 2, room.value.height / 2, s < 1.05 ? 1 : between(s, 1, MAX));
      const flung = !calm.value && (vx !== 0 || vy !== 0);
      glide(flung ? [scale, x + vx * INERTIA, y + vy * INERTIA] : [scale, x, y], flung ? 0.42 : GLIDE);
    };

    /** The fingers left, with this velocity. */
    const leave = (by: Grip['by'], vx: number, vy: number) => {
      'worklet';
      if (grip.value?.by === by) settle(vx, vy);
    };

    /** The finger left without moving the book: what it stopped goes on to a good place. */
    const untouch = () => {
      'worklet';
      if (run.value === touched.value && lens.value[0] !== goal.value[0]) glide(goal.value, GLIDE);
      else if (run.value === touched.value) settle(0, 0);
      else leave('pan', 0, 0);
    };

    const stop = () => {
      'worklet';
      run.value += 1;
    };

    return { step, toggle, reset, landed, resize, normal, touch, untouch, take, move, leave, stop };
  }, []);

  return { lens, actions };
}
