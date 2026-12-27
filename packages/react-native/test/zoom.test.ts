// The zoom together with the turn, with fingers and a clock of our own.
import { describe, expect, it, vi } from 'vitest';
import type { Layout } from '../src/layout.ts';
import { useTurn } from '../src/turn.ts';
import { pending, play, type Hand } from './native.tsx';

// The hooks run once, outside of a component.
vi.mock('react', async (load) => ({ ...(await load<object>()), useEffect: () => {}, useMemo: (make: () => unknown) => make(), useRef: (current: unknown) => ({ current }) }));

const page: Layout = { W: 300, H: 420, double: false, side: 1, lead: 1, count: 8 };
const pair: Layout = { ...page, double: true };
const phone = { width: 348, height: 700 };
const wide = { width: 700, height: 440 };

function open(layout = page, room = phone, index = 0, reduced = false) {
  const log: string[] = [];
  const told = { scale: 1, sharp: null as number | null };
  const turn = useTurn(layout, index, { drag: true, reduced, zoom: true, enlarged: false }, {
    start: (from, to) => log.push(`start ${from} ${to}`),
    land: (i, completed) => log.push(`land ${i} ${completed}`),
    move: (i) => log.push(`move ${i}`),
    aim: (scale) => (told.scale = scale),
    sharpen: (sharp) => (told.sharp = sharp),
  });
  turn.actions.relayout(layout, room, index);
  const [pinch, pan] = turn.gestures.zoom as unknown as [Hand, Hand];
  const finger = turn.gestures.turn as unknown as Hand;
  const two = (scale: number, focalX: number, focalY = 350, numberOfPointers = 2) => ({ scale, focalX, focalY, numberOfPointers });
  return {
    turn, log, told, pinch, pan, finger, two,
    lens: () => turn.lens.value.map((v) => Math.round(v * 100) / 100),
    /** What is shown at a point of the stage. */
    under: (x: number, y: number) => {
      const [s, left, top] = turn.lens.value;
      return [(x - left) / s, (y - top) / s];
    },
    zoomIn(times = 1) {
      for (let i = 0; i < times; i++) {
        turn.actions.zoomStep(1);
        play(0.5);
      }
    },
  };
}

describe('pinching', () => {
  it('enlarges around the fingers, up to 4 times, and comes back to 1', () => {
    const v = open();
    v.pinch.onStart(v.two(1, 150));
    v.pinch.onUpdate(v.two(3, 150));
    expect(v.under(150, 350)).toEqual([150, 350]);
    v.pinch.onUpdate(v.two(9, 150));
    v.pinch.onFinalize({}, true);
    play(0.5);
    expect([v.lens()[0], v.told]).toEqual([4, { scale: 4, sharp: 0 }]);
    v.pinch.onStart(v.two(1, 150));
    v.pinch.onUpdate(v.two(0.1, 200));
    v.pinch.onFinalize({}, true);
    play(0.5);
    expect([v.lens(), v.told, v.log, pending()]).toEqual([[1, 0, 0], { scale: 1, sharp: null }, [], 0]);
  });
  it('goes on with one finger without a jump, also when the last event of two has its place', () => {
    for (const early of [false, true]) {
      const v = open();
      v.pinch.onStart(v.two(1, 150));
      v.pinch.onUpdate(v.two(3, 150));
      const before = v.lens();
      if (early) v.pinch.onUpdate(v.two(3, 60));
      v.pinch.onUpdate(v.two(3, 60, 350, 1));
      expect(v.lens()).toEqual(before);
      v.pinch.onUpdate(v.two(3, 40, 340, 1));
      expect(v.lens()).toEqual([3, before[1]! - 20, before[2]! - 10]);
    }
  });
  it('goes on when a lifted finger comes back', () => {
    const v = open();
    v.zoomIn();
    v.pinch.onStart(v.two(1, 150));
    v.pinch.onUpdate(v.two(1, 150, 350, 1));
    // The new finger is one too many for the pan, that begins and fails at once.
    v.pinch.onUpdate(v.two(1, 150));
    v.pan.onBegin({ x: 100, y: 300 });
    v.pan.onFinalize({}, false);
    v.pinch.onUpdate(v.two(1.4, 150));
    expect(v.lens()[0]).toBe(3.5);
  });
  it('gives back the sheet in the hand', () => {
    const v = open();
    v.finger.onBegin({ x: 280, y: 200 });
    v.finger.onUpdate({ x: 150, y: 200 });
    play(0.1);
    v.pinch.onStart(v.two(1, 150));
    v.finger.onUpdate({ x: 20, y: 200 }); // on iOS the drag goes on
    v.pinch.onUpdate(v.two(2, 150));
    v.finger.onEnd({ x: 20, velocityX: -900, velocityY: 0 }, true);
    v.finger.onFinalize({});
    v.pinch.onFinalize({}, true);
    play(1);
    expect([v.log, v.lens()[0]]).toEqual([['start 0 1', 'land 0 false'], 2]);
  });
  it('enlarges the new page if the sheet was already falling to it', () => {
    const v = open();
    v.turn.actions.advance(1, true);
    play(0.3);
    v.pinch.onStart(v.two(1, 150));
    v.pinch.onUpdate(v.two(2, 150));
    v.pinch.onFinalize({}, true);
    play(0.3);
    expect(v.told.sharp).toBeNull(); // not the page that leaves
    play(1);
    expect([v.log, v.lens()[0], v.told]).toEqual([['start 0 1', 'land 1 true'], 2, { scale: 2, sharp: 1 }]);
  });
});

describe('one finger', () => {
  it('moves the enlarged book, with inertia and up to its edges, and never turns', () => {
    const v = open();
    v.zoomIn();
    const [, x] = v.lens();
    v.finger.onBegin({ x: 200, y: 200 });
    v.finger.onUpdate({ x: 20, y: 200 });
    v.finger.onFinalize({});
    v.pan.onBegin({ x: 200, y: 300 });
    v.pan.onStart({ x: 190, y: 300 });
    v.pan.onUpdate({ x: 170, y: 300 });
    expect(v.lens()[1]).toBe(x! - 20);
    v.pan.onEnd({ x: 170, y: 300, velocityX: -200, velocityY: 0 }, true);
    v.pan.onFinalize({}, true);
    play(0.6);
    expect(v.lens()[1]).toBeCloseTo(x! - 20 - 36, 0);
    v.pan.onStart({ x: 0, y: 0 });
    v.pan.onUpdate({ x: 900, y: 0 });
    v.pan.onEnd({ x: 900, y: 0, velocityX: 5000, velocityY: 0 }, true);
    play(0.6);
    expect([v.lens()[1], v.log]).toEqual([-60, []]);
  });
  it('that only touches lets the book end its way, and one that turns waits for nobody', () => {
    const v = open();
    v.pinch.onStart(v.two(1, 150));
    v.pinch.onUpdate(v.two(5, 150));
    v.pinch.onFinalize({}, true);
    play(0.05);
    v.pan.onBegin({ x: 100, y: 100 });
    v.pan.onFinalize({}, false);
    play(0.5);
    expect(v.lens()[0]).toBe(4);
    v.turn.actions.zoomAt(100, 100); // back to 1
    play(0.05);
    const [ox, oy] = [24, 140]; // the book in the stage
    const [s, left, top] = v.turn.lens.value;
    v.finger.onBegin({ x: (290 + ox - left) / s - ox, y: (200 + oy - top) / s - oy });
    expect(v.lens()).toEqual([1, 0, 0]);
    v.finger.onUpdate({ x: 150, y: 200 });
    v.finger.onEnd({ x: 150, velocityX: -300, velocityY: 0 }, true);
    v.finger.onFinalize({});
    play(1);
    expect(v.log).toEqual(['start 0 1', 'land 1 true']);
  });
  it('that touches the book on its way back to 1 does not leave it halfway', () => {
    const v = open();
    v.zoomIn();
    v.turn.actions.zoomStep(-1);
    play(0.05);
    v.pan.onBegin({ x: 100, y: 100 }); // React has not turned the pan off yet
    v.pan.onFinalize({}, false);
    play(0.5);
    expect([v.lens(), v.told.scale]).toEqual([[1, 0, 0], 1]);
  });
  it('a button pressed while a finger is down is obeyed', () => {
    const v = open();
    v.zoomIn();
    v.pan.onBegin({ x: 100, y: 100 });
    v.turn.actions.zoomStep(-1);
    play(0.05);
    v.pan.onFinalize({}, false);
    play(0.5);
    expect(v.lens()).toEqual([1, 0, 0]);
  });
});

describe('the enlarged book', () => {
  it('goes to 2.5 at a double tap and back', () => {
    const v = open();
    v.turn.actions.zoomAt(100, 300);
    expect(v.told.scale).toBe(2.5); // told at once, for the buttons
    play(0.5);
    expect([v.lens()[0], v.under(100, 300)[0]]).toEqual([2.5, 100]);
    v.turn.actions.zoomAt(200, 300);
    play(0.5);
    expect(v.lens()).toEqual([1, 0, 0]);
  });
  it('goes back to the normal size when a page is asked for', () => {
    const v = open();
    v.zoomIn();
    v.turn.actions.advance(1, true);
    play(0.5);
    expect([v.lens(), v.told]).toEqual([[1, 0, 0], { scale: 1, sharp: null }]);
    play(1);
    v.zoomIn();
    v.turn.actions.goTo(1, true); // the open one
    expect(v.lens()[0]).toBe(2.5);
    v.turn.actions.goTo(5, false);
    expect([v.lens(), v.log]).toEqual([[1, 0, 0], ['start 0 1', 'land 1 true', 'move 1', 'move 5']]);
  });
  it('lasts when it is enlarged while the sheet turns, and centers the new pages', () => {
    const v = open(pair, wide);
    v.turn.actions.advance(1, true);
    play(0.2);
    v.turn.actions.zoomStep(1);
    play(1);
    expect([v.lens()[0], v.told.sharp]).toEqual([2.5, 1]);
  });
  it('keeps the place in another size, and lets it go with other pages', () => {
    const v = open(pair, wide, 1);
    v.zoomIn();
    v.pan.onStart({ x: 0, y: 0 });
    v.pan.onUpdate({ x: -300, y: 0 });
    v.pan.onEnd({ x: -300, y: 0, velocityX: 0, velocityY: 0 }, true);
    play(0.5);
    expect(v.told.sharp).toBe(2);
    const spot = (v.under(350, 220)[0]! - 350) / 420;
    v.turn.actions.relayout({ ...pair, W: 450, H: 630 }, { width: 1000, height: 650 }, 1);
    expect(v.lens()[0]).toBe(2.5);
    expect((v.under(500, 325)[0]! - 500) / 630).toBeCloseTo(spot);
    v.turn.actions.relayout(page, phone, 1);
    expect(v.lens()).toEqual([1, 0, 0]);
  });
  it('does not glide with reduced motion', () => {
    const v = open(page, phone, 0, true);
    v.turn.actions.zoomStep(1);
    expect([v.lens()[0], v.told, pending()]).toEqual([2.5, { scale: 2.5, sharp: 0 }, 0]);
    v.pan.onStart({ x: 0, y: 0 });
    v.pan.onEnd({ x: 0, y: 0, velocityX: 900, velocityY: 0 }, true);
    expect([v.lens()[1], pending()]).toEqual([-261, 0]);
  });
  it('counts two quick presses of a button as two, before the first frame too', () => {
    for (const wait of [0, 0.05]) {
      const v = open();
      v.turn.actions.zoomStep(1);
      play(wait);
      v.turn.actions.zoomStep(1);
      play(0.5);
      expect(v.lens()[0]).toBe(4);
      v.turn.actions.zoomStep(-1);
      play(wait);
      v.turn.actions.zoomStep(-1);
      play(0.5);
      expect(v.lens()).toEqual([1, 0, 0]);
    }
  });
  it('can be cancelled before the first frame', () => {
    const v = open();
    v.turn.actions.zoomAt(100, 300);
    v.turn.actions.zoomAt(100, 300);
    play(0.5);
    expect([v.lens(), v.told.scale]).toEqual([[1, 0, 0], 1]);
    v.zoomIn(0);
    v.turn.actions.zoomStep(1);
    v.turn.actions.zoomStep(-1);
    play(0.5);
    expect(v.lens()).toEqual([1, 0, 0]);
  });
  it('gets to its size when a finger touches or moves the book on the way', () => {
    const v = open();
    v.turn.actions.zoomAt(100, 300);
    play(0.05);
    v.pan.onBegin({ x: 100, y: 100 });
    v.pan.onFinalize({}, false);
    play(0.5);
    expect([v.lens()[0], v.under(100, 300)[0]]).toEqual([2.5, 100]);
    v.turn.actions.zoomStep(1);
    play(0.05);
    v.pan.onBegin({ x: 200, y: 300 });
    v.pan.onStart({ x: 190, y: 300 });
    v.pan.onUpdate({ x: 170, y: 300 });
    v.pan.onEnd({ x: 170, y: 300, velocityX: 0, velocityY: 0 }, true);
    v.pan.onFinalize({}, true);
    play(0.5);
    expect(v.lens()[0]).toBe(4);
    // A pinch does choose the size.
    v.turn.actions.zoomStep(-1);
    play(0.05);
    const half = v.turn.lens.value[0];
    v.pinch.onStart(v.two(1, 150));
    v.pinch.onUpdate(v.two(0.9, 150));
    v.pinch.onFinalize({}, true);
    play(0.5);
    expect(v.turn.lens.value[0]).toBeCloseTo(half * 0.9);
  });
  it('does nothing before it has room', () => {
    const v = open({ ...page, W: 0, H: 0 }, { width: 0, height: 0 });
    v.turn.actions.zoomStep(1);
    expect([v.lens(), v.told.scale]).toEqual([[1, 0, 0], 1]);
  });
});
