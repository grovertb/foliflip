import type { FlipBookPlugin } from './types.ts';

export interface ZoomOptions {
  /** Times the size of the page, 1 or more. Default: 4. */
  max?: number;
}

const DOUBLE = 2.5; // what a double tap and the button give
const SHARP = 1.5; // from here on, the page gets its sharpest image

type XY = [number, number];
type View = [scale: number, x: number, y: number];

/** Pinch, double tap, buttons, keyboard and Ctrl with the wheel. */
export function zoom({ max = 4 }: ZoomOptions = {}): FlipBookPlugin {
  if (!(max >= 1 && max < Infinity)) throw new RangeError('foliflip: max must be a number, 1 or more');
  /** Addresses that failed. */
  const lost = new Set<string>();
  return {
    name: 'zoom',
    setup(host) {
      const { root, stage, book, signal } = host;
      const doc = root.ownerDocument;
      const win = doc.defaultView!;
      const lens = doc.createElement('div');
      lens.style.cssText = 'position:absolute;inset:0;display:grid;place-items:center;transform-origin:0 0';
      stage.style.position = 'relative';
      stage.append(lens);
      lens.append(book);

      // The lens shows a point p of the stage at p * s + [x, y].
      let s = 1;
      let x = 0;
      let y = 0;
      let frame = 0;
      let timer = 0;
      let swallow = false;
      /** Where the lens is going, or where it rests. A glide follows it if it changes on the way. */
      let goal: View = [1, 0, 0];
      let shown = '';
      let flew = false;
      let size = '';
      /** What the middle of the stage shows, measured from the first page in heights of the book. */
      let spot: XY = [0, 0];
      const fingers = new Map<number, XY>();
      let pinch: { distance: number; s: number; x: number; y: number } | null = null;
      let pan: { from: XY; x: number; y: number; vx: number; vy: number; time: number; moved: boolean } | null = null;
      let press: { at: XY; time: number } | null = null;
      let tap: { at: XY; time: number } | null = null;
      let detail: { page: number; el: HTMLElement; layer: HTMLElement; abort: AbortController; lost: boolean } | null = null;

      const local = (e: { clientX: number; clientY: number }): XY => {
        const r = stage.getBoundingClientRect();
        const k = r.width / stage.offsetWidth || 1; // hidden, it has no size
        return [(e.clientX - r.left) / k, (e.clientY - r.top) / k];
      };
      const center = (el: Element) => {
        const r = el.getBoundingClientRect();
        return local({ clientX: r.left + r.width / 2, clientY: r.top + r.height / 2 });
      };
      const between = (v: number, a: number, b: number) => Math.max(a, Math.min(b, v));
      const middle = (): XY => [stage.clientWidth / 2, stage.clientHeight / 2];
      const far = (a: XY, b: XY) => Math.hypot(a[0] - b[0], a[1] - b[1]);
      /** Middle of the first two fingers, and how far apart they are. */
      const pair = () => {
        const [a, b] = [...fingers.values()] as [XY, XY];
        return [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2, Math.max(1, far(a, b))] as const;
      };

      const origin = (): XY => [book.offsetLeft + (host.page(host.visible()[0]!)?.offsetLeft ?? 0), book.offsetTop];

      /** Where the lens may rest at a scale: the pages fill the stage, or stay centered in it. */
      function bound(scale: number, tx: number, ty: number): XY {
        const pages = host.visible().map((i) => host.page(i)!);
        if (scale === 1 || !pages[0]) return [0, 0];
        const left = book.offsetLeft + Math.min(...pages.map((el) => el.offsetLeft));
        const right = book.offsetLeft + Math.max(...pages.map((el) => el.offsetLeft + el.offsetWidth));
        const axis = (view: number, a: number, b: number, t: number) =>
          (b - a) * scale <= view ? (view - (a + b) * scale) / 2 : between(t, view - b * scale, -a * scale);
        return [axis(stage.clientWidth, left, right, tx), axis(stage.clientHeight, book.offsetTop, book.offsetTop + book.offsetHeight, ty)];
      }

      function place(scale: number, tx: number, ty: number) {
        // The corner may be up, or a sheet in the hand.
        if (s === 1 && scale !== 1) host.letGo();
        [s, x, y] = [scale, tx, ty];
        lens.style.transform = s === 1 ? 'none' : `translate(${x}px,${y}px) scale(${s})`;
        lens.style.willChange = 'transform'; // until it rests
        // Read by the browser when the next finger comes down.
        stage.style.touchAction = book.style.touchAction = s > 1 ? 'none' : 'pan-y';
      }

      function glide(scale: number, tx: number, ty: number, ms = 260) {
        stop();
        const from = [s, x, y] as const;
        goal = [scale, ...bound(scale, tx, ty)];
        if (host.reduced() || from.every((v, i) => Math.abs(v - goal[i]!) < 0.01)) {
          place(...goal);
          return rest();
        }
        let begun = 0;
        const step = (now: number) => {
          begun ||= now;
          const u = Math.min(1, (now - begun) / ms);
          const k = 1 - (1 - u) ** 4;
          if (u === 1) {
            frame = 0;
            place(...goal);
            return rest();
          }
          place(...(from.map((v, i) => v + (goal[i]! - v) * k) as View));
          frame = win.requestAnimationFrame(step);
        };
        frame = win.requestAnimationFrame(step);
      }
      function stop() {
        win.cancelAnimationFrame(frame);
        frame = 0;
        win.clearTimeout(timer);
      }
      /** Without its own layer, the browser draws the page again at the real size: sharp text. */
      function rest() {
        lens.style.willChange = '';
        const [cx, cy] = middle();
        const [left, top] = origin();
        const height = book.offsetHeight || 1;
        spot = [((cx - x) / s - left) / height, ((cy - y) / s - top) / height];
        sharpen();
        buttons();
      }

      /** Scales keeping what is under a point where it is. */
      function around([cx, cy]: XY, scale: number): View {
        return [scale, cx - ((cx - x) / s) * scale, cy - ((cy - y) / s) * scale];
      }
      const to = (scale: number, at = middle()) => glide(...around(at, between(scale, 1, max)));
      /** Moves what is under a point, and still gets to the scale it was going to. */
      const shove = (at: XY, dx: number, dy: number) => {
        const [scale, tx, ty] = around(at, goal[0]);
        glide(scale, tx + dx, ty + dy);
      };

      /** Loads the sharpest version of the page in the middle, only that one. */
      function sharpen() {
        const wanted = s > SHARP && book.offsetWidth ? closest() : null;
        if (detail && (detail.page !== wanted || host.page(detail.page) !== detail.el)) {
          detail.abort.abort();
          detail.layer.remove();
          detail = null;
        }
        if (wanted === null || detail) return;
        const el = host.page(wanted)!;
        const opts = host.options();
        const layer = doc.createElement('div');
        const abort = new AbortController();
        const draw = opts.book ? image(wanted, layer, abort.signal) : opts.renderZoom?.(wanted, layer, { signal: abort.signal });
        if (!draw) return;
        layer.style.cssText = 'position:absolute;inset:0;opacity:0;pointer-events:none;container-type:size';
        const pictures = el.querySelectorAll('.ff-box>img');
        // Over the page image, under its hotspots.
        if (pictures.length) pictures[pictures.length - 1]!.after(layer);
        // Not in the content, that may replace what it has.
        else el.append(layer);
        const now = (detail = { page: wanted, el, layer, abort, lost: false as boolean });
        draw.then(
          () => (layer.style.opacity = '1'),
          (error) => {
            if (abort.signal.aborted) return;
            now.lost = true;
            host.failed(error, wanted);
          },
        );
      }
      function closest() {
        // Of two pages, the one in the middle of the stage.
        const right = (stage.clientWidth / 2 - x) / s - book.offsetLeft > book.offsetWidth / 2;
        const [a, b] = host.visible() as [number?, number?];
        return b !== undefined && right !== !!host.page(a!)!.offsetLeft ? b : (a ?? null);
      }
      function image(page: number, layer: HTMLElement, until: AbortSignal) {
        const [best, other] = [...(host.options().book!.pages[page]!.images ?? [])].sort((a, b) => b.width - a.width);
        if (!other) return null;
        const img = doc.createElement('img');
        img.alt = '';
        until.addEventListener('abort', () => img.removeAttribute('src'));
        layer.append(img);
        const url = host.resolve(best!.src);
        const show = async (): Promise<void> => {
          if (until.aborted) return;
          img.src = url;
          try {
            await img.decode();
          } catch (error) {
            // Twice: the browser may keep that answer, so it is asked for past its cache.
            if (!until.aborted && lost.delete(url) && (await fetch(url, { cache: 'reload', mode: 'no-cors', signal: until }).catch(() => {}))) return show();
            lost.add(url);
            throw error;
          }
        };
        return show();
      }
      win.addEventListener('online', () => {
        if (!detail?.lost) return;
        detail.page = -1; // draws it again
        sharpen();
      }, { signal });

      /** Moves at once, for wheels and trackpads: they already go little by little. A glide goes on, to the new place. */
      const jump = (scale: number, tx: number, ty: number) => {
        goal = [scale, ...bound(scale, tx, ty)];
        if (frame) return;
        stop();
        place(...goal);
        timer = win.setTimeout(rest, 150);
      };
      const scaleTo = (at: XY, scale: number) => jump(...around(at, between(scale, 1, max)));
      const zoomOut = host.button('M5 12h14', () => to(goal[0] > DOUBLE ? DOUBLE : 1));
      const zoomIn = host.button('M12 5v14M5 12h14', () => to(goal[0] < DOUBLE ? DOUBLE : max));
      zoomOut.parentElement!.prepend(zoomOut);
      function buttons() {
        const { labels } = host.options();
        for (const [el, name, off] of [[zoomIn, labels?.zoomIn ?? 'Zoom in', s >= max], [zoomOut, labels?.zoomOut ?? 'Zoom out', s <= 1]] as const) {
          el.setAttribute('aria-label', name);
          el.setAttribute('aria-disabled', String(off));
        }
      }

      const options = { signal, capture: true };
      const active = { signal, passive: false };
      /** Begins a pinch with the first two fingers. */
      const grip = () => {
        const [mx, my, distance] = pair();
        pinch = { distance, s, x: (mx - x) / s, y: (my - y) / s };
        pan = null;
      };
      const hold = (at: XY, time: number) => {
        stop();
        pan = { from: at, x, y, vx: 0, vy: 0, time, moved: false };
      };

      stage.addEventListener('pointerdown', (e) => {
        if (e.pointerType === 'mouse' && e.button) return;
        // An element that goes away takes its pointerup with it.
        if (e.isPrimary) {
          fingers.clear();
          pinch = pan = null;
        }
        swallow = false;
        if (!fingers.size && host.owns(e, true)) return;
        const at = local(e);
        fingers.set(e.pointerId, at);
        press = fingers.size === 1 ? { at, time: e.timeStamp } : null;
        // On its way back to 1, it gets there at once.
        if (fingers.size === 1 && goal[0] === 1 && s !== 1) {
          stop();
          place(1, 0, 0);
          rest();
        }
        if (fingers.size === 1 && s === 1) return; // the viewer turns pages
        e.stopPropagation();
        if (fingers.size === 1) return hold(at, e.timeStamp);
        if (fingers.size > 2) return;
        host.letGo();
        stop();
        grip();
      }, options);

      win.addEventListener('pointermove', (e) => {
        const old = fingers.get(e.pointerId);
        // Zoomed in, the mouse does not lift corners.
        if (!old) return void (s > 1 && e.composedPath().includes(stage) && e.stopPropagation());
        if (e.pointerType === 'mouse' && !e.buttons) return up(e);
        const at = local(e);
        fingers.set(e.pointerId, at);
        if (press && far(press.at, at) > 10) press = null;
        if (pinch) {
          e.stopPropagation();
          swallow = true;
          const [mx, my, distance] = pair();
          // A little beyond the limits, and it comes back when the fingers leave.
          const scale = between((pinch.s * distance) / pinch.distance, 0.8, max * 1.2);
          place(scale, mx - pinch.x * scale, my - pinch.y * scale);
        } else if (pan) {
          e.stopPropagation();
          if (!pan.moved && far(pan.from, at) < (e.pointerType === 'mouse' ? 3 : 8)) return;
          if (!pan.moved) [pan.moved, pan.from] = [true, at];
          swallow = true;
          const dt = Math.max(1, e.timeStamp - pan.time);
          pan.vx = pan.vx * 0.6 + ((at[0] - old[0]) / dt) * 0.4;
          pan.vy = pan.vy * 0.6 + ((at[1] - old[1]) / dt) * 0.4;
          pan.time = e.timeStamp;
          place(s, ...bound(s, pan.x + at[0] - pan.from[0], pan.y + at[1] - pan.from[1]));
        }
      }, options);

      function up(e: PointerEvent) {
        if (!fingers.delete(e.pointerId)) return;
        let more = 0;
        if (pinch || pan) e.stopPropagation();
        if (pinch) {
          if (fingers.size > 1) return grip();
          pinch = null;
          if (fingers.size && s > 1) hold([...fingers.values()][0]!, e.timeStamp);
          // Goes on a little, unless the finger was still.
        } else if (pan?.moved && !host.reduced() && e.timeStamp - pan.time < 80) more = 180;
        if (!fingers.size) {
          const { vx, vy } = pan ?? { vx: 0, vy: 0 };
          pan = null;
          const [scale, tx, ty] = around(middle(), between(s < 1.05 ? 1 : s, 1, max));
          glide(scale, tx + vx * more, ty + vy * more, more ? 420 : 260);
        }

        const at = local(e);
        const quick = press && e.type === 'pointerup' && e.timeStamp - press.time < 300;
        press = null;
        if (!quick || host.owns(e) || host.options().tapToTurn) return void (tap = null);
        if (tap && e.timeStamp - tap.time < 350 && far(tap.at, at) < 40) {
          tap = null;
          to(s > 1 ? 1 : DOUBLE, at);
        } else tap = { at, time: e.timeStamp };
      }
      win.addEventListener('pointerup', up, options);
      win.addEventListener('pointercancel', up, options);
      stage.addEventListener('click', (e) => {
        if (!e.detail) return;
        if (swallow) e.preventDefault();
        else if (s === 1 || !host.options().tapToTurn || host.owns(e)) return;
        swallow = false;
        e.stopPropagation();
      }, options);
      stage.addEventListener('dragstart', (e) => s > 1 && e.preventDefault(), { signal });
      // Safari scrolls and zooms the page around unless both are stopped.
      stage.addEventListener('touchmove', (e) => {
        if ((e.touches.length > 1 || (s > 1 && !host.owns(e, true))) && e.cancelable) e.preventDefault();
      }, active);

      stage.addEventListener('wheel', (e) => {
        if (fingers.size) return;
        // Without looking at deltaMode, Firefox gives pixels too.
        if (e.ctrlKey) scaleTo(local(e), goal[0] * Math.exp(-between(e.deltaY, -25, 25) * 0.01));
        else if (goal[0] > 1) jump(goal[0], goal[1] - e.deltaX, goal[2] - e.deltaY);
        else return;
        e.preventDefault();
      }, active);
      // The trackpad of Safari on a Mac.
      let base = 1;
      for (const type of ['gesturestart', 'gesturechange'])
        stage.addEventListener(type, (e) => {
          e.preventDefault();
          const g = e as unknown as { scale: number; clientX: number; clientY: number };
          if (type === 'gesturestart') base = s;
          else if (!fingers.size) scaleTo(local(g), base * g.scale);
        }, active);

      root.addEventListener('keydown', (e) => {
        if (e.ctrlKey || e.metaKey || e.altKey || host.owns(e, true)) return;
        const dx = { ArrowLeft: 0.3, ArrowRight: -0.3 }[e.key] ?? 0;
        const dy = { ArrowUp: 0.3, ArrowDown: -0.3 }[e.key] ?? 0;
        // Around what has the focus, so that it stays in sight.
        const el = e.target as Element;
        const at = book.contains(el) ? center(el) : undefined;
        if (e.key === '+' || e.key === '=') to(goal[0] * 1.5, at);
        else if (e.key === '-') to(goal[0] / 1.5, at);
        else if (Math.max(s, goal[0]) > 1 && e.key === 'Escape') to(1);
        else if (goal[0] > 1 && (dx || dy)) shove(middle(), dx * stage.clientWidth, dy * stage.clientHeight);
        else return;
        e.preventDefault();
        e.stopPropagation();
      }, options);
      // With the keyboard, what has the focus must be in sight.
      book.addEventListener('focusin', (e) => {
        const el = e.target as Element;
        if (goal[0] === 1 || !el.matches(':focus-visible')) return;
        const at = center(el);
        const [cx, cy] = middle();
        shove(at, cx - at[0], cy - at[1]);
      }, { signal });
      signal.addEventListener('abort', () => {
        stop();
        detail?.abort.abort();
      });

      place(1, 0, 0);
      rest();
      return (turning) => {
        if (!stage.clientWidth) return; // hidden: it comes back as it was
        if (turning && flew) return;
        const now = host.visible().join();
        // A turn already sent it back to 1. If it is larger, it was enlarged in the meantime.
        const same = now === shown || flew;
        shown = now;
        flew = turning;
        if (turning) return void (goal[0] !== 1 && to(1));
        if (!fingers.size) {
          let [scale, tx, ty] = same ? goal : [1, 0, 0];
          const height = book.offsetHeight;
          const room = [stage.clientWidth, stage.clientHeight, height].join();
          if (room !== size) {
            // Another size, as when a phone is turned: the same spot stays in the middle.
            size = room;
            const [cx, cy] = middle();
            const [left, top] = origin();
            tx = cx - (left + spot[0] * height) * scale;
            ty = cy - (top + spot[1] * height) * scale;
          }
          const next: View = [scale, ...bound(scale, tx, ty)];
          // If it is on its way to a good place, it goes on.
          if (next.some((v, i) => v !== goal[i])) {
            stop();
            place(...(goal = next));
            return rest();
          }
        }
        sharpen();
        buttons();
      };
    },
  };
}
