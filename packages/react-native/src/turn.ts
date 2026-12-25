import { fold, spring } from '@foliflip/fold';
import { useEffect, useMemo } from 'react';
import { Gesture } from 'react-native-gesture-handler';
import { ReduceMotion, useDerivedValue, useSharedValue, withTiming } from 'react-native-reanimated';
import { scheduleOnRN, scheduleOnUI } from 'react-native-worklets';
import { cornerAt, FLICK, gripY, stepOf, turns } from './gesture.ts';
import { canGo, clampPage, first, pagesOf, second, shiftOf, spineX, spreadOf, type Layout } from './layout.ts';
import type { Room } from './lens.ts';
import { cutOf } from './pose.ts';
import { useZoom, type ZoomEvents } from './zoom.ts';

// Same values as the web viewer.
const OMEGA = 12; // critically damped: 99 % of the way in 0.55 s
const FOLLOW = 0.039; // seconds the paper takes to catch up with the finger
const TURN = 0.8; // seconds of an automatic turn

/** What React hears about. Always the same functions. */
export interface TurnEvents extends ZoomEvents {
  start: (from: number, to: number) => void;
  /** `to` is the page the turn led to, also when the sheet went back. `asked`: by a button or the app, not by a finger. */
  land: (index: number, completed: boolean, to: number, asked: boolean) => void;
  /** The page changed without a turn. */
  move: (index: number, asked: boolean) => void;
}

interface TurnSettings {
  drag: boolean;
  reduced: boolean;
  zoom: boolean;
  /** The finger moves the book instead of turning its pages. */
  enlarged: boolean;
}

const FINGER = {
  /** Where it is, and where it went down. */
  x: 0, y: 0, x0: 0, y0: 0,
  corner: 0 as 1 | -1 | 0,
  /** Distance from the finger to the paper, when the sheet moves from where it is. */
  gripX: 0, gripY: 0,
  /** How far the paper goes for each point of the finger. */
  gain: 1,
  caught: false,
  dragging: false,
  /** It can still take a sheet. */
  open: false,
};

/** The whole turn runs on the UI thread, also which page is open. React is told when it starts and when it lands. */
export function useTurn(initialLayout: Layout, initialIndex: number, { drag, reduced, zoom, enlarged }: TurnSettings, on: TurnEvents) {
  const layout = useSharedValue(initialLayout);
  const index = useSharedValue(initialIndex);
  const calm = useSharedValue(reduced);
  const turning = useSharedValue(false);
  /** Direction of the turn, or of the last one. */
  const forward = useSharedValue(true);
  /** Position and page it leads to, side of the sheet in the air, and height where it is grabbed. */
  const plan = useSharedValue({ to: 0, page: 0, dir: 1 as 1 | -1, start: 0, gy: 0, asked: false });
  /** Where it lands if nothing else happens. */
  const commit = useSharedValue(false);
  const x = useSharedValue(0);
  const y = useSharedValue(0);
  const finger = useSharedValue(FINGER);
  const run = useSharedValue(0);
  const opacity = useSharedValue(1);
  const { lens, actions: lensActions } = useZoom({ layout, index, turning, calm }, on);

  const sheet = useDerivedValue(() => {
    const { W, H } = layout.value;
    return turning.value ? fold(W, H, plan.value.gy, x.value, y.value, plan.value.dir) : null;
  });
  const flat = useDerivedValue(() => !sheet.value || sheet.value.flat);
  const cut = useDerivedValue(() => (sheet.value ? cutOf(layout.value, sheet.value, plan.value.dir) : null));
  /** Moves the book while a cover opens or closes. */
  const shift = useDerivedValue(() => {
    const L = layout.value;
    const rest = shiftOf(L, spreadOf(L, index.value));
    return sheet.value ? rest + (shiftOf(L, plan.value.to) - rest) * sheet.value.t : rest;
  });

  useEffect(() => {
    calm.value = reduced;
  }, [calm, reduced]);

  const actions = useMemo(() => {
    const { start: onStart, land: onLand, move: onMove } = on;
    const here = () => {
      'worklet';
      return spreadOf(layout.value, index.value);
    };

    /** Lands the sheet at once, wherever it was going. */
    const settle = () => {
      'worklet';
      run.value += 1; // stops the loop
      finger.value = { ...finger.value, dragging: false };
      if (!turning.value) return;
      if (commit.value) index.value = plan.value.page;
      turning.value = false;
      scheduleOnRN(onLand, index.value, commit.value, plan.value.page, plan.value.asked);
      lensActions.landed();
    };

    /** Lands it because the app asked for something. The finger that is down does not take the next sheet. */
    const interrupt = () => {
      'worklet';
      settle();
      finger.value = { ...finger.value, open: false };
    };

    /** Calls `step` with the seconds elapsed until it returns true. */
    const loop = (step: (seconds: number) => boolean) => {
      'worklet';
      run.value += 1;
      const id = run.value;
      let begun = 0;
      const tick = (now: number) => {
        if (run.value !== id) return;
        begun = begun || now;
        if (step((now - begun) / 1000)) settle();
        else requestAnimationFrame(tick);
      };
      requestAnimationFrame(tick);
    };

    const begin = (to: number, gy: number, page: number, commits: boolean) => {
      'worklet';
      const L = layout.value;
      const pos = here();
      const isForward = to > pos;
      // Alone, the sheet always turns on the same spine: going back, it returns from past it.
      const dir = (L.double && !isForward ? -L.side : L.side) as 1 | -1;
      const start = (L.double || isForward ? dir : -dir) * L.W;
      // Only what is asked for commits from the start.
      plan.value = { to, page, dir, start, gy, asked: commits };
      forward.value = isForward;
      commit.value = commits;
      x.value = start;
      y.value = gy;
      turning.value = true;
      scheduleOnRN(onStart, (first(L, pos) ?? second(L, pos))!, page);
      lensActions.reset(true);
    };

    const beginStep = (step: number, gy: number, commits: boolean) => {
      'worklet';
      const L = layout.value;
      const to = here() + step;
      begin(to, gy, (first(L, to) ?? second(L, to))!, commits);
    };

    /** Where the finger puts the paper, from the spine of a book that is not shifted. */
    const paperX = () => {
      'worklet';
      const f = finger.value;
      return f.x + (f.gain - 1) * (f.x - f.x0) - spineX(layout.value) + f.gripX;
    };

    /** On its way and past the middle: a new gesture is for the next sheet. */
    const leaves = () => {
      'worklet';
      return commit.value && x.value * plan.value.start < 0;
    };

    const follow = () => {
      'worklet';
      finger.value = { ...finger.value, dragging: true };
      let previous = 0;
      // Smoothed by time, so it feels the same at 60 and 120 Hz.
      loop((s) => {
        const k = 1 - Math.exp((previous - s) / FOLLOW);
        previous = s;
        const f = finger.value;
        x.value += (paperX() - shift.value - x.value) * k;
        y.value += (f.y + f.gripY - y.value) * k;
        return false;
      });
    };

    /** The sheet moves with the finger from where it is, without a jump. */
    const hold = (caught: boolean) => {
      'worklet';
      // The edge of the page that returns advances as much as the finger, and the corner twice as much.
      const gain = layout.value.double || forward.value ? 1 : 2;
      finger.value = { ...finger.value, gain, caught, gripX: 0, gripY: 0 };
      finger.value = { ...finger.value, gripX: x.value - paperX() + shift.value, gripY: y.value - finger.value.y };
      follow();
    };

    /** A short fade takes the place of the movement. */
    const fade = () => {
      'worklet';
      opacity.value = 0.2;
      opacity.value = withTiming(1, { duration: 160, reduceMotion: ReduceMotion.Never });
    };

    /** The sheet falls to one side with the velocity it had. */
    const release = (vx: number, vy: number, commits: boolean) => {
      'worklet';
      finger.value = { ...finger.value, dragging: false };
      commit.value = commits;
      if (calm.value) {
        settle();
        fade();
        return;
      }
      const { start, gy } = plan.value;
      const x0 = x.value;
      const y0 = y.value;
      const goal = commits ? -start : start;
      let landed = false;
      loop((s) => {
        // Stays down after the first contact, so a fast flick does not bounce.
        let next = landed ? goal : spring(x0, goal, vx, OMEGA, 1, s)[0];
        landed = landed || (s > 0 && (goal - next) * Math.sign(goal - x0) < 0.5);
        if (landed) next = goal;
        x.value = next;
        y.value = spring(y0, gy, vy, OMEGA, 1, s)[0];
        return s > 0.75 || (landed && Math.abs(y.value - gy) < 0.5);
      });
    };

    /** The finger takes a sheet, as soon as it says which one. */
    const start = () => {
      'worklet';
      const f = finger.value;
      if (f.dragging || !f.open) return;
      const L = layout.value;
      const step = stepOf(L, f.corner, f.x - f.x0, f.y - f.y0);
      if (!step) return;
      finger.value = { ...f, open: false };
      const from = here();
      const flying = turning.value;
      const was = { x: x.value, y: y.value - plan.value.gy };
      if (flying && !leaves()) return hold(true);
      settle(); // the one that was landing, if any
      if (!canGo(L, here(), step)) return;
      beginStep(step, gripY(L.H, f.y0), false);
      // The same sheet comes back from where it was, with its tilt.
      if (flying && plan.value.to === from) {
        x.value = was.x;
        y.value = plan.value.gy + was.y;
      }
      if (!L.double && step < 0) hold(false);
      else follow();
    };

    const goTo = (target: number, animate: boolean) => {
      'worklet';
      interrupt();
      const L = layout.value;
      if (!L.count) return;
      const page = clampPage(target, L.count);
      const to = spreadOf(L, page);
      if (to === here() || !L.W || !animate) {
        if (to !== here()) lensActions.reset(false);
        index.value = page;
        scheduleOnRN(onMove, page, true);
        return;
      }
      begin(to, L.H, page, true);
      if (calm.value) {
        settle();
        fade();
        return;
      }
      const from = x.value;
      loop((s) => {
        const u = Math.min(1, s / TURN);
        const angle = Math.PI * (u < 0.5 ? 4 * u ** 3 : 1 - (-2 * u + 2) ** 3 / 2);
        x.value = from * Math.cos(angle);
        y.value = L.H - Math.sin(angle) * L.H * 0.16;
        return u >= 1;
      });
    };

    const advance = (step: number, animate: boolean) => {
      'worklet';
      interrupt();
      const L = layout.value;
      const to = here() + step;
      if (canGo(L, here(), step)) goTo((first(L, to) ?? second(L, to))!, animate);
    };

    /** Another size or another book: a sheet in the air lands first, and the page is kept. */
    const relayout = (next: Layout, room: Room, asked: number) => {
      'worklet';
      interrupt();
      const open = pagesOf(layout.value, here()).join();
      // Until there are pages, the one asked for is only known by React.
      if (!layout.value.count) index.value = asked;
      layout.value = next;
      const page = next.count ? clampPage(index.value, next.count) : index.value;
      if (page !== index.value) {
        index.value = page;
        scheduleOnRN(onMove, page, false);
      }
      lensActions.resize(room, pagesOf(next, here()).join() === open);
    };

    const stop = () => {
      'worklet';
      run.value += 1;
      lensActions.stop();
    };

    const down = (px: number, py: number) => {
      'worklet';
      const L = layout.value;
      const corner = cornerAt(L, here(), px - shift.value, py);
      finger.value = { ...FINGER, x: px, y: py, x0: px, y0: py, corner, open: true };
      if (turning.value && !leaves()) hold(true);
    };

    const move = (px: number, py: number) => {
      'worklet';
      finger.value = { ...finger.value, x: px, y: py };
      start();
    };

    const up = (px: number, vx: number, vy: number) => {
      'worklet';
      finger.value = { ...finger.value, x: px };
      const f = finger.value;
      if (!f.dragging) return;
      const L = layout.value;
      const { start: from, to } = plan.value;
      const v = vx * f.gain;
      // Measured with the book where it is when the sheet stands on the spine.
      const middle = (shiftOf(L, here()) + shiftOf(L, to)) / 2;
      release(v, vy, turns(L, { to: -Math.sign(from), dx: f.x - f.x0, vx, reach: paperX() - middle + FLICK * v, caught: f.caught }));
    };

    /** The finger left without dragging, or the system took the gesture away. */
    const cancel = () => {
      'worklet';
      // One caught on its way to another page still gets there.
      if (finger.value.dragging) release(0, 0, commit.value);
      finger.value = { ...finger.value, open: false };
    };

    const zoomStep = (way: 1 | -1) => {
      'worklet';
      cancel();
      lensActions.step(way);
    };

    const zoomAt = (px: number, py: number) => {
      'worklet';
      cancel();
      lensActions.toggle(px, py);
    };

    return { goTo, advance, relayout, stop, down, move, up, cancel, zoomStep, zoomAt, unzoom: lensActions.reset };
  }, []);

  useEffect(() => () => scheduleOnUI(actions.stop), [actions]);

  const gestures = useMemo(() => {
    const { down, move, up, cancel } = actions;
    const pinch = Gesture.Pinch()
      .enabled(zoom)
      .onStart((e) => {
        'worklet';
        cancel(); // the sheet in the hand goes back
        lensActions.take('pinch', e.numberOfPointers, e.focalX, e.focalY, e.scale);
      })
      .onUpdate((e) => {
        'worklet';
        lensActions.move('pinch', e.numberOfPointers, e.focalX, e.focalY, e.scale);
      })
      .onFinalize(() => {
        'worklet';
        lensActions.leave('pinch', 0, 0);
      });
    const pan = Gesture.Pan()
      .enabled(zoom && enlarged)
      .maxPointers(1)
      .minDistance(8)
      .onBegin(() => {
        'worklet';
        lensActions.touch();
      })
      .onStart((e) => {
        'worklet';
        lensActions.take('pan', 1, e.x, e.y, 1);
      })
      .onUpdate((e) => {
        'worklet';
        lensActions.move('pan', 1, e.x, e.y, 1);
      })
      .onEnd((e, success) => {
        'worklet';
        if (success) lensActions.leave('pan', e.velocityX, e.velocityY);
      })
      .onFinalize((_e, success) => {
        'worklet';
        if (!success) lensActions.untouch();
      });
    const turn = Gesture.Pan()
      .enabled(drag && !enlarged)
      .maxPointers(1)
      // A tap that slips up or down is still a tap. With manualActivation() quick swipes are lost.
      .activeOffsetX([-8, 8])
      .activeOffsetY([-16, 16])
      // On iOS the drag would not let the pinch begin.
      .simultaneousWithExternalGesture(pinch)
      .onBegin((e) => {
        'worklet';
        const at = lensActions.normal(e.x, e.y);
        if (at) down(at[0], at[1]);
      })
      .onStart((e) => {
        'worklet';
        move(e.x, e.y);
      })
      .onUpdate((e) => {
        'worklet';
        move(e.x, e.y);
      })
      .onEnd((e, success) => {
        'worklet';
        if (success) up(e.x, e.velocityX, e.velocityY);
      })
      .onFinalize(() => {
        'worklet';
        cancel();
      });
    return { turn, zoom: Gesture.Simultaneous(pinch, pan) };
  }, [actions, lensActions, drag, zoom, enlarged]);

  return { layout, index, turning, forward, plan, flat, cut, shift, opacity, lens, gestures, actions };
}

export type Turn = ReturnType<typeof useTurn>;
