// The turn from the first touch to the landing, with a finger and a clock of our own.
import { describe, expect, it, vi } from 'vitest';
import type { Layout } from '../src/layout.ts';
import { useTurn } from '../src/turn.ts';
import { pending, play, type Hand } from './native.tsx';

// The hooks run once, outside of a component.
vi.mock('react', async (load) => ({ ...(await load<object>()), useEffect: () => {}, useMemo: (make: () => unknown) => make(), useRef: (current: unknown) => ({ current }) }));

const single: Layout = { W: 300, H: 420, double: false, side: 1, lead: 1, count: 8 };
const double: Layout = { ...single, double: true };
const room = { width: 700, height: 440 };

function open(layout: Layout, index = 0, reduced = false) {
  const log: string[] = [];
  const turn = useTurn(layout, index, { drag: true, reduced, zoom: true, enlarged: false }, {
    start: (from, to) => log.push(`start ${from} ${to}`),
    land: (i, completed) => log.push(`land ${i} ${completed}`),
    move: (i) => log.push(`move ${i}`),
    aim: () => {},
    sharpen: () => {},
  });
  const pan = turn.gestures.turn as unknown as Hand;
  const at = { x: 0, y: 0 };
  const finger = {
    down: (x: number, y: number) => pan.onBegin(Object.assign(at, { x, y })),
    /** In steps of 10 points, one per frame. */
    drag(dx: number, dy = 0) {
      const steps = Math.ceil(Math.hypot(dx, dy) / 10);
      const from = { ...at };
      for (let i = 1; i <= steps; i++) {
        pan.onUpdate(Object.assign(at, { x: from.x + (dx * i) / steps, y: from.y + (dy * i) / steps }));
        play(0.016);
      }
    },
    up(velocityX = 0) {
      pan.onEnd({ ...at, velocityX, velocityY: 0 }, true);
      pan.onFinalize({ ...at });
    },
    cancel: () => pan.onFinalize({ ...at }),
  };
  return { turn, log, finger, index: () => turn.index.value };
}

describe('a single page', () => {
  it('turns when the finger goes far, and goes back when it does not', () => {
    const { finger, log, index, turn } = open(single);
    finger.down(280, 400);
    finger.drag(-60);
    finger.up();
    play(1);
    expect(log).toEqual(['start 0 1', 'land 0 false']);
    finger.down(280, 400);
    finger.drag(-120);
    finger.up();
    play(1);
    expect(log.slice(2)).toEqual(['start 0 1', 'land 1 true']);
    expect([index(), turn.turning.value, pending()]).toEqual([1, false, 0]);
  });
  it('comes back from the middle of the page', () => {
    const { finger, log } = open(single, 3);
    finger.down(150, 200);
    finger.drag(120);
    finger.up();
    play(1);
    expect(log).toEqual(['start 3 2', 'land 2 true']);
  });
  it('turns to the other side when reading goes right to left', () => {
    const { finger, log } = open({ ...single, side: -1 }, 3);
    finger.down(20, 400);
    finger.drag(120);
    finger.up();
    play(1);
    finger.down(150, 400);
    finger.drag(-120);
    finger.up();
    play(1);
    expect(log).toEqual(['start 3 4', 'land 4 true', 'start 4 3', 'land 3 true']);
  });
  it('takes the next sheet while the last one still falls', () => {
    const { finger, log } = open(single);
    for (let i = 0; i < 3; i++) {
      finger.down(280, 200);
      finger.drag(-60);
      finger.up(-1500);
      play(0.2);
    }
    play(1);
    expect(log.filter((it) => it.startsWith('land'))).toEqual(['land 1 true', 'land 2 true', 'land 3 true']);
  });
  it('catches a sheet that has not passed the middle, without a jump', () => {
    const { turn, finger, log } = open(single);
    turn.actions.goTo(1, true);
    play(0.2);
    expect(turn.cut.value!.shade).toBeGreaterThan(0);
    finger.down(200, 200);
    const before = turn.cut.value!.clip;
    play(0.1);
    turn.cut.value!.clip.forEach((n, i) => expect(n).toBeCloseTo(before[i]!, 3));
    finger.cancel(); // it was a tap: the sheet still arrives
    play(1);
    expect(log).toEqual(['start 0 1', 'land 1 true']);
  });
  it('goes back when the system takes the gesture away', () => {
    const { finger, log } = open(single);
    finger.down(280, 200);
    finger.drag(-200);
    finger.cancel();
    play(1);
    expect(log).toEqual(['start 0 1', 'land 0 false']);
  });
  it('stays at the ends, and leaves vertical moves alone', () => {
    const { finger, log } = open(single);
    finger.down(150, 200);
    finger.drag(150);
    finger.up();
    finger.down(150, 200);
    finger.drag(0, 150);
    finger.up();
    play(1);
    expect(log).toEqual([]);
  });
});

describe('two pages', () => {
  it('turns past the spine, also while the cover moves to its place', () => {
    const { finger, log, turn } = open(double);
    expect(turn.shift.value).toBe(-150);
    finger.down(430, 400);
    finger.drag(-60);
    finger.up();
    play(1);
    expect(log).toEqual(['start 0 1', 'land 0 false']);
    finger.down(430, 400);
    finger.drag(-280);
    finger.up();
    play(1);
    expect(log.slice(2)).toEqual(['start 0 1', 'land 1 true']);
    expect(turn.shift.value).toBeCloseTo(0);
  });
  it('goes back from the left page', () => {
    const { finger, log } = open(double, 3);
    finger.down(20, 400);
    finger.drag(400);
    finger.up();
    play(1);
    expect(log).toEqual(['start 3 1', 'land 1 true']);
  });
});

describe('what the app asks for', () => {
  it('arrives at the page, and the newest one wins', () => {
    const { turn, log, index } = open(double);
    turn.actions.goTo(6, true);
    play(0.1);
    turn.actions.goTo(3, true);
    play(1);
    expect(log).toEqual(['start 0 6', 'land 6 true', 'start 5 3', 'land 3 true']);
    turn.actions.advance(1, false);
    turn.actions.goTo(99, false);
    turn.actions.advance(1, true);
    expect(index()).toBe(7);
    expect(log.slice(4)).toEqual(['move 5', 'move 7']);
  });
  it('lands at once with reduced motion', () => {
    const { turn, log } = open(single, 0, true);
    turn.actions.advance(1, true);
    expect(log).toEqual(['start 0 1', 'land 1 true']);
  });
  it('keeps the page when the size changes, and lands the sheet in the air', () => {
    const { turn, log, index, finger } = open(single, 3);
    turn.actions.relayout(double, room, 3);
    expect(index()).toBe(3);
    turn.actions.advance(1, true);
    play(0.1);
    turn.actions.relayout(single, room, 0);
    expect(index()).toBe(5);
    finger.down(280, 400);
    finger.drag(-100);
    turn.actions.relayout({ ...single, count: 4 }, room, 0);
    finger.drag(-100);
    finger.up();
    play(1);
    expect(index()).toBe(3);
    expect(log).toEqual(['start 3 5', 'land 5 true', 'start 5 6', 'land 5 false', 'move 3']);
  });
  it('starts at the page asked for while the book was loading', () => {
    const { turn, index } = open({ ...single, count: 0 });
    turn.actions.goTo(2, true);
    turn.actions.relayout(single, room, 5);
    expect(index()).toBe(5);
  });
});
