import { fold, spring } from '@foliflip/fold';
import { parseBook, resolveUrl } from '@foliflip/fold/book';
import { bookPages } from './book-page.ts';
import type { FlipBookBaseOptions, FlipBookController, FlipBookOptions, Labels, TurnOptions } from './types.ts';

const OMEGA = 12; // critically damped: 99 % of the way in 0.55 s
const FOLLOW = 0.039; // seconds the paper takes to catch up with the finger
const TURN = 0.8; // seconds of an automatic turn
const FLICK = 0.15; // seconds of velocity added to the finger when it lets go

const INTERACTIVE = 'a[href],button,input,select,textarea,label,summary,audio,video,[contenteditable],[tabindex],[role=button]';
// These need the drag or the arrow keys for themselves.
const OWN_INPUT = 'input,select,textarea,audio,video,[contenteditable]:not([contenteditable=false]),[data-no-turn]';

const LABELS: Omit<Labels, 'zoomIn' | 'zoomOut'> = {
  book: 'Book',
  previous: 'Previous page',
  next: 'Next page',
  retry: 'Try again',
  pages: (n, total) => (n.length > 1 ? `Pages ${n[0]} and ${n[1]} of ${total}` : `Page ${n[0]} of ${total}`),
};

type Options = FlipBookBaseOptions & Required<Pick<FlipBookBaseOptions, 'pageCount' | 'renderPage'>> & { base?: string };

// Changing any of these moves the pages, so a sheet in the air lands first.
const LAYOUT = ['book', 'baseUrl', 'pageCount', 'renderPage', 'pageAspectRatio', 'spread', 'direction', 'cover'] as const;

interface Page {
  el: HTMLElement;
  abort: AbortController;
  /** Shows until there is something to see. */
  number: HTMLElement;
  /** Only in a page that failed. */
  retry?: HTMLElement | undefined;
}

interface Turn {
  /** Spread and page it leads to. */
  to: number;
  page: number;
  dir: 1 | -1;
  /** Height where the sheet is grabbed. */
  gy: number;
  start: number;
  end: number;
  x: number;
  y: number;
  front: number;
  back: number | null;
  under: number | null;
  still: number | null;
  /** Where it lands if nothing else happens. */
  commit: boolean;
  /** Only the corner lifted by the mouse, not a real turn yet. */
  hint: boolean;
}

interface Touch {
  id: number;
  /** Client coordinates: first, last, and the resting left and top of the book. */
  x0: number;
  y0: number;
  x: number;
  y: number;
  left: number;
  top: number;
  /** Scale applied by the page around the viewer. */
  scale: number;
  vx: number;
  vy: number;
  time: number;
  corner: number;
  /** Distance from the finger to the paper, when the sheet moves from where it is. */
  ox: number;
  oy: number;
  /** How far the paper goes for each pixel of the finger. */
  gain: number;
  active: boolean;
  caught: boolean;
  moved: boolean;
}

export function createFlipBook(container: HTMLElement, options: FlipBookOptions): FlipBookController {
  const doc = container.ownerDocument;
  const win = doc.defaultView!;
  const reducedQuery = win.matchMedia('(prefers-reduced-motion: reduce)');
  const life = new AbortController();
  const { signal } = life;

  const plugins = options.plugins ?? [];
  const fits = new Set<(width: number) => void>();
  /** What the app asked for, and what it means once the book is read. */
  let asked: FlipBookBaseOptions = { ...options };
  let opts = read(asked);
  let W = 0;
  let H = 0;
  let double = false;
  let index = clamp(opts.initialPageIndex ?? 0);
  let pos = index; // spread when double, page when single
  let turn: Turn | null = null;
  let touch: Touch | null = null;
  let hover = { x: 0, y: 0 };
  let frame = 0;
  let shift = 0; // centers a lone cover
  let restShift = 0;
  let brake = false;
  let swallow = false;
  let reported = `${index},`;
  let landing = false;
  let queued: (() => void) | null = null;
  let dirty = false; // new pages were accepted but are not in place yet
  const pages = new Map<number, Page>();
  let open: number[] = []; // pages of the last spread where the reader stopped
  const hooks: ((turning: boolean) => void)[] = [];

  const node = <K extends keyof HTMLElementTagNameMap>(tag: K, name: string, parent: HTMLElement) => {
    const el = doc.createElement(tag);
    el.className = name;
    parent.append(el);
    return el;
  };
  const root = doc.createElement('div');
  root.className = 'foliflip';
  root.tabIndex = 0;
  root.setAttribute('role', 'region');
  const stage = node('div', 'ff-stage', root);
  const book = node('div', 'ff-book', stage);
  const paper = node('div', 'ff-page ff-paper', book);
  const under = node('div', 'ff-under', book);
  const underShade = node('div', 'ff-shade', under);
  const over = node('div', 'ff-over', book);
  const overShade = node('div', 'ff-shade', over);
  const bar = node('div', 'ff-controls', root);
  const button = (path: string, run: () => void) => {
    const b = node('button', 'ff-button', bar);
    b.type = 'button';
    // Not innerHTML: sites with Trusted Types forbid it.
    const svg = doc.createElementNS('http://www.w3.org/2000/svg', 'svg');
    svg.setAttribute('viewBox', '0 0 24 24');
    svg.setAttribute('aria-hidden', 'true');
    const line = doc.createElementNS(svg.namespaceURI, 'path');
    line.setAttribute('d', path);
    svg.append(line);
    b.append(svg);
    b.addEventListener('click', run, { signal });
    return b;
  };
  const before = button('M15 5l-7 7 7 7', () => advance(-1));
  const status = node('output', 'ff-status', bar);
  const after = button('M9 5l7 7-7 7', () => advance(1));

  // Book layout. `side` is 1 when reading goes left to right.
  const side = () => (opts.direction === 'rtl' ? -1 : 1);
  const lead = () => (opts.cover === false ? 0 : 1);
  const spine = () => (double || side() < 0 ? W : 0);
  const last = () => (double ? Math.floor((opts.pageCount - 1 + lead()) / 2) : opts.pageCount - 1);
  const spreadOf = (i: number) => (double ? Math.floor((i + lead()) / 2) : i);
  const valid = (i: number) => (i >= 0 && i < opts.pageCount ? i : null);
  const first = (k: number) => valid(double ? 2 * k - lead() : k);
  const second = (k: number) => (double ? valid(2 * k - lead() + 1) : null);
  const pagesOf = (k: number) => [first(k), second(k)].filter((i) => i !== null);
  const shiftOf = (k: number) =>
    !double || !opts.pageCount ? 0 : Math.round((first(k) === null ? -side() : second(k) === null ? side() : 0) * (W / 2));
  const canGo = (step: number) => pos + step >= 0 && pos + step <= last();
  const reduced = () => (opts.motion === 'reduced' || (opts.motion !== 'full' && reducedQuery.matches));

  /** Checks the options. A book becomes a pageCount and a renderPage. */
  function read(o: FlipBookBaseOptions, old?: Options): Options {
    if (o.book) {
      const same = old?.book === o.book && old.baseUrl === o.baseUrl;
      const book = same ? o.book : parseBook(o.book);
      const { width, height } = book.pages[0]!;
      let base = o.baseUrl ?? '';
      try {
        base = new URL(base, doc.baseURI).href;
      } catch {
        // A document without an address, such as about:blank. Complete addresses still work.
      }
      return {
        ...o,
        base,
        pageCount: book.pages.length,
        pageAspectRatio: width / height,
        direction: o.direction ?? book.direction,
        cover: o.cover ?? book.cover,
        renderPage: same ? old.renderPage : bookPages(book, base, {
          plugins,
          onWidth(callback, until) {
            callback(W);
            fits.add(callback);
            until.addEventListener('abort', () => fits.delete(callback));
          },
          goToId: (id) => goTo(book.pages.findIndex((p) => p.id === id)),
          tap: (event) => opts.onHotspotTap?.(event),
          onReady(i) {
            const page = pages.get(i);
            if (!page?.retry) return;
            rescue(page.retry);
            page.retry.remove();
            page.retry = undefined;
          },
          onError: lose,
        }),
      };
    }
    if (!o.renderPage) throw new TypeError('foliflip: needs a book, or pageCount and renderPage');
    if (!Number.isInteger(o.pageCount) || o.pageCount! < 0) throw new RangeError('foliflip: pageCount must be a whole number, 0 or more');
    if (!((o.pageAspectRatio ?? 1) > 0 && (o.pageAspectRatio ?? 1) < Infinity)) throw new RangeError('foliflip: pageAspectRatio must be a positive number');
    return o as Options;
  }
  function clamp(i: number) {
    return Math.max(0, Math.min(opts.pageCount - 1, Math.trunc(i) || 0));
  }

  function size() {
    const width = stage.clientWidth - 24;
    const height = stage.clientHeight - 16;
    if (width <= 0 || height <= 0) return null;
    const ratio = opts.pageAspectRatio ?? 0.7071;
    const pair = opts.spread === 'double' || (opts.spread !== 'single' && width >= 700 && width / height > ratio * 1.35);
    const w = Math.max(1, Math.floor(Math.min(width / (pair ? 2 : 1), height * ratio)));
    const h = Math.max(1, Math.round(w / ratio));
    return w === W && h === H && pair === double ? null : { w, h, pair };
  }

  function measure() {
    if (!size() || (turn && !land())) return;
    // Measured again: the app may have changed something when the sheet landed.
    const now = size();
    if (!now) return;
    index = clamp(index);
    W = now.w;
    H = now.h;
    double = now.pair;
    book.style.setProperty('--ff-w', `${W}px`);
    book.style.setProperty('--ff-h', `${H}px`);
    book.style.width = `${double ? 2 * W : W}px`;
    for (const fit of fits) fit(W);
    pos = spreadOf(index);
    arrange();
    report();
    resume();
  }

  function failed(error: unknown, pageIndex: number) {
    if (opts.onError) opts.onError({ error, pageIndex });
    else console.error('foliflip: could not render page', pageIndex, error);
  }

  /** The page could not be shown: it keeps its number, and gets a button to try again. */
  function lose(error: unknown, i: number) {
    const page = pages.get(i);
    if (page && !page.retry) {
      const content = page.el.firstChild as HTMLElement;
      // Not over what the app could write, nor over an image. If a larger one hid them all, it comes back.
      if (opts.book ? [...content.querySelectorAll<HTMLImageElement>('.ff-box>img')].some((img) => img.naturalWidth && !img.className) : content.firstChild) page.number.remove();
      else content.after(page.number);
      page.number.classList.remove('ff-soon');
      const again = node('button', 'ff-retry', page.el);
      again.type = 'button';
      again.textContent = text('retry');
      again.addEventListener('click', reload);
      page.retry = again;
    }
    failed(error, i);
  }

  /** Mounts again the pages that failed. */
  function reload() {
    for (const [i, { el, retry }] of [...pages]) {
      if (!retry) continue;
      rescue(el);
      unmount(i);
    }
    arrange();
  }

  function mount(i: number) {
    if (pages.has(i)) return;
    const el = doc.createElement('div');
    el.className = 'ff-page';
    el.setAttribute('role', 'group');
    const abort = new AbortController();
    // Reading order in the document, whatever order pages are mounted in.
    let next: HTMLElement = paper;
    let nearest = Infinity;
    for (const [j, p] of pages) if (j > i && j < nearest) (nearest = j), (next = p.el);
    book.insertBefore(el, next);
    const content = node('div', 'ff-content', el);
    const number = node('div', opts.book ? 'ff-number' : 'ff-number ff-soon', el);
    number.textContent = String(i + 1);
    number.setAttribute('aria-hidden', 'true');
    pages.set(i, { el, abort, number });
    const seen = () => number.remove();
    // Any image of a book is enough, also the small one.
    if (opts.book) content.addEventListener('load', seen, true);
    const context = { signal: abort.signal, goTo };
    (async () => opts.renderPage(i, content, context))().then(seen, (error) => {
      if (!abort.signal.aborted) lose(error, i);
    });
    // Most pages of an app are ready at once.
    if (!opts.book && content.firstChild) seen();
  }

  function unmount(i: number) {
    const page = pages.get(i);
    pages.delete(i);
    page?.abort.abort();
    page?.el.remove();
  }

  /** Moves the focus to the book before the element that has it goes away. */
  function rescue(el: HTMLElement) {
    if (el.contains((root.getRootNode() as Document | ShadowRoot).activeElement)) root.focus({ preventScroll: true });
  }

  /** Mounts, stacks and hides pages. Runs when a turn starts or ends, never on every frame. */
  function arrange() {
    if (!W || signal.aborted) return;
    const current = pagesOf(pos);
    const stack = new Map<number, number>();
    if (turn) {
      if (turn.still !== null) stack.set(turn.still, 1);
      if (turn.under !== null) stack.set(turn.under, 1);
      stack.set(turn.front, 3);
      if (turn.back !== null) stack.set(turn.back, 5);
    } else for (const i of current) stack.set(i, 1);

    if (!turn) {
      // It may have failed before the reader got here.
      for (const i of current) if (!open.includes(i) && pages.get(i)?.retry) unmount(i);
      open = current;
    }

    const keep = new Set(stack.keys());
    // A long jump only needs its own pages; the neighbours come when it lands.
    if (!turn || Math.abs(turn.to - pos) === 1) for (let k = pos - 1; k <= pos + 1; k++) for (const i of pagesOf(k)) keep.add(i);
    for (const i of [...keep].sort((a, b) => a - b)) mount(i);

    // Focus would be lost inside a page that is about to be hidden.
    for (const [i, { el }] of pages) if (!current.includes(i)) rescue(el);

    for (const [i, { el }] of [...pages]) {
      if (!keep.has(i)) {
        unmount(i);
        continue;
      }
      const right = double ? ((i + lead()) % 2 === 1) === side() > 0 : side() > 0;
      const s = el.style;
      const z = stack.get(i);
      el.inert = !current.includes(i);
      el.classList.toggle('ff-right', right);
      el.setAttribute('aria-label', label([i]));
      s.visibility = z ? 'visible' : 'hidden';
      s.zIndex = String(z ?? 0);
      s.left = double && right && i !== turn?.back ? `${W}px` : '0';
      s.transform = 'none';
      // Clipped too: content can set its own visibility.
      s.clipPath = z && i !== turn?.back ? 'none' : 'inset(50%)';
    }
    root.classList.toggle('ff-turning', !!turn && !turn.hint);
    if (!turn) {
      for (const el of [paper, under, over]) el.style.visibility = 'hidden';
      // At rest there are no transforms: they can blur the text.
      shift = restShift = shiftOf(pos);
      book.style.left = `${shift}px`;
      book.style.transform = 'none';
      say();
      before.setAttribute('aria-disabled', String(!canGo(-1)));
      after.setAttribute('aria-disabled', String(!canGo(1)));
    } else paint();
    tell();
  }
  function tell() {
    for (const hook of hooks) hook(!!turn && !turn.hint);
  }

  const text = <K extends keyof typeof LABELS>(key: K) => opts.labels?.[key] ?? LABELS[key];
  // The app never gets an empty list to write a page number.
  const label = (list: number[]) => (list[0] === undefined ? '' : text('pages')(list.map((i) => i + 1), opts.pageCount));

  /** Writes the page number, only if it changed: screen readers read it aloud. */
  function say() {
    const now = label(pagesOf(pos));
    if (status.textContent !== now) status.textContent = now;
  }

  const polygon = (p: number[]) => {
    if (p.length < 6) return 'polygon(0 0,0 0,0 0)';
    let s = '';
    for (let i = 0; i < p.length; i += 2) s += `${i ? ',' : ''}${p[i]}px ${p[i + 1]}px`;
    return `polygon(${s})`;
  };

  /** One frame of the turn. Only touches transform, clip-path, opacity and visibility. */
  function paint() {
    const g = turn!;
    const S = spine();
    const x = g.dir > 0 ? S : S - W;
    const f = fold(W, H, g.gy, g.x, g.y, g.dir);
    shift = restShift + (shiftOf(g.to) - restShift) * f.t;
    book.style.transform = `translate(${shift - restShift}px,0)`;
    pages.get(g.front)!.el.style.clipPath = f.flat ? 'none' : polygon(f.frontClip);
    const back = g.back === null ? paper : pages.get(g.back)!.el;
    const show = f.flat ? 'hidden' : 'visible';
    back.style.visibility = over.style.visibility = show;
    under.style.visibility = g.under === null ? 'hidden' : show;
    if (f.flat) return;

    const [a, b, c, d, e, h] = f.back;
    // Alone, the sheet leaves past the spine: it fades instead of waiting there until it lands.
    back.style.opacity = over.style.opacity = double ? '' : String(Math.min(1, (1 - f.t) / 0.3));
    back.style.transform = `matrix(${a},${b},${c},${d},${e + S},${h})`;
    back.style.clipPath = polygon(f.backClip);
    const wide = 0.25 + 0.75 * Math.min(1, f.depth / W);
    under.style.left = `${x}px`;
    under.style.opacity = String(Math.min(1, 4 * f.t * (1 - f.t) + 0.15));
    underShade.style.transform = `matrix(${f.nx * wide},${f.ny * wide},${-f.ny},${f.nx},${f.mx + S - x},${f.my})`;
    const flap: number[] = [];
    for (let i = 0; i < f.backClip.length; i += 2) {
      const u = f.backClip[i]!;
      const v = f.backClip[i + 1]!;
      flap.push(a * u + c * v + e + S, b * u + d * v + h);
    }
    over.style.clipPath = polygon(flap);
    overShade.style.transform = `matrix(${-f.nx * wide},${-f.ny * wide},${f.ny},${-f.nx},${f.mx + S},${f.my})`;
  }

  /** Prepares a sheet. `page` is the page index to report when it lands. */
  function begin(to: number, gy: number, page = pagesOf(to)[0]!, hint = false, commit = false) {
    const forward = to > pos;
    const base = { to, page, gy, y: gy, commit, hint };
    if (double) {
      const dir = (forward ? side() : -side()) as 1 | -1;
      const [front, back, below, still] = forward
        ? [second(pos), first(to), second(to), first(pos)]
        : [first(pos), second(to), first(to), second(pos)];
      turn = { ...base, dir, start: dir * W, end: -dir * W, x: dir * W, front: front!, back, under: below, still };
    } else {
      const dir = side() as 1 | -1;
      const start = forward ? dir * W : -dir * W;
      turn = { ...base, dir, start, end: -start, x: start, front: forward ? pos : to, back: null, under: forward ? to : pos, still: null };
    }
    arrange();
    if (!hint) opts.onTurnStart?.({ from: pagesOf(pos)[0]!, to: page });
  }

  /** Lands the sheet at once, wherever it was going. */
  function settle() {
    win.cancelAnimationFrame(frame);
    if (touch?.active) touch = null;
    const g = turn;
    if (!g) return;
    turn = null;
    if (g.commit) {
      pos = g.to;
      index = g.page;
    }
    arrange();
    if (!g.hint) opts.onTurnEnd?.({ pageIndex: index, completed: g.commit });
    report();
  }

  /**
   * Lands the sheet because something newer is about to happen. A turn asked for by the app
   * meanwhile waits for resume(), or gives way to the newer one. False if the app destroyed the book.
   */
  function land() {
    const outer = landing;
    landing = true;
    queued = null;
    try {
      settle();
    } finally {
      landing = outer;
    }
    return !signal.aborted;
  }
  function resume() {
    const go = queued;
    queued = null;
    go?.();
  }

  /** Tells the app when the page changes, but not about the first one. */
  function report() {
    const visiblePages = pagesOf(pos);
    const now = [index, ...visiblePages].join();
    if (signal.aborted || now === reported) return;
    const initial = reported === `${index},`;
    reported = now;
    if (!initial) opts.onPageChange?.({ pageIndex: index, visiblePages });
  }

  /** Calls `step` with the seconds elapsed until it returns true. */
  function loop(step: (seconds: number) => boolean) {
    win.cancelAnimationFrame(frame);
    let begun = 0;
    const tick = (now: number) => {
      begun ||= now;
      if (step((now - begun) / 1000)) return settle();
      paint();
      frame = win.requestAnimationFrame(tick);
    };
    frame = win.requestAnimationFrame(tick);
  }

  const fade = () => book.animate([{ opacity: 0.2 }, { opacity: 1 }], 160);

  /** The sheet falls to one side with the velocity it had. */
  function release(vx: number, vy: number, commit: boolean) {
    const g = turn!;
    const { x: x0, y: y0 } = g;
    const goal = commit ? g.end : g.start;
    g.commit = commit;
    if (reduced()) {
      settle();
      fade();
      return;
    }
    let landed = false;
    loop((s) => {
      // Stays down after the first contact, so a fast flick does not bounce.
      if (s > 0 && !landed) g.x = spring(x0, goal, vx, OMEGA, 1, s)[0];
      landed ||= s > 0 && (goal - g.x) * Math.sign(goal - x0) < 0.5;
      if (landed) g.x = goal;
      g.y = spring(y0, g.gy, vy, OMEGA, 1, s)[0];
      return s > 0.75 || (landed && Math.abs(g.y - g.gy) < 0.5);
    });
  }

  function goTo(target: number, { animate = true }: TurnOptions = {}) {
    if (signal.aborted || !opts.pageCount || Number.isNaN(target)) return;
    if (landing) return void (queued = () => goTo(target, { animate }));
    if (!land()) return;
    queued = null; // this one is newer
    const page = clamp(target);
    const to = spreadOf(page);
    if (to === pos || !W || !animate) {
      index = page;
      if (to !== pos) {
        pos = to;
        arrange();
      }
      return report();
    }
    begin(to, H, page, false, true);
    const g = turn;
    if (!g) return; // the app destroyed or moved the book from onTurnStart
    if (reduced()) {
      settle();
      fade();
      return;
    }
    loop((s) => {
      const u = Math.min(1, s / TURN);
      const angle = Math.PI * (u < 0.5 ? 4 * u ** 3 : 1 - (-2 * u + 2) ** 3 / 2);
      g.x = g.start * Math.cos(angle);
      g.y = H - Math.sin(angle) * H * 0.16;
      return u >= 1;
    });
  }

  function advance(step: number, turnOptions?: TurnOptions) {
    if (landing) return void (queued = () => advance(step, turnOptions));
    if (land() && canGo(step)) goTo(pagesOf(pos + step)[0]!, turnOptions);
    else resume();
  }

  // Gestures. Paper coordinates start at the top of the spine.
  const toPaper = (t: Touch) => [(t.x + (t.gain - 1) * (t.x - t.x0) - t.left) / t.scale - shift - spine() + t.ox, (t.y - t.top) / t.scale + t.oy] as const;
  const box = () => {
    const r = book.getBoundingClientRect();
    const scale = r.width / book.offsetWidth;
    return { left: r.left - shift * scale, top: r.top, scale };
  };
  /** 1 for a right corner, -1 for a left one, 0 anywhere else or if there is no page to turn. */
  function cornerAt(e: { clientX: number; clientY: number }, size: number) {
    const r = book.getBoundingClientRect();
    if (e.clientY > r.top + size && e.clientY < r.bottom - size) return 0;
    const c = e.clientX > r.right - size ? 1 : e.clientX < r.left + size ? -1 : 0;
    return c && canGo(c * side()) ? c : 0;
  }
  const grip = () => Math.min(88, W * 0.3);
  /** The event comes from something inside the viewer that matches the selector. */
  const owns = (e: Event, selector: string) => e.composedPath().some((el, i, path) => i < path.indexOf(root) && (el as Element).matches?.(selector));

  function follow(t: Touch) {
    t.active = true;
    try {
      book.setPointerCapture(t.id);
    } catch {
      // The pointer is already gone; its pointerup or pointercancel is on the way.
    }
    let previous = 0;
    // Smoothed by time, so it feels the same at 60 and 120 Hz.
    loop((s) => {
      const k = 1 - Math.exp((previous - s) / FOLLOW);
      previous = s;
      const [x, y] = toPaper(t);
      turn!.x += (x - turn!.x) * k;
      turn!.y += (y - turn!.y) * k;
      return false;
    });
  }

  /** A sheet that comes back alone, from past the spine. */
  const returning = (g: Turn) => !double && g.start * g.dir < 0;
  /** The sheet moves with the finger from where it is, without a jump. */
  function hold(t: Touch) {
    // The edge of the page that returns advances as much as the finger, and the corner twice as much.
    t.gain = returning(turn!) ? 2 : 1;
    const [x, y] = toPaper(t);
    t.ox += turn!.x - x;
    t.oy += turn!.y - y;
    follow(t);
  }
  /** Catches the sheet in the air. */
  function grab(t: Touch) {
    t.caught = true;
    hold(t);
  }
  /** On its way and past the middle: a new gesture is for the next sheet, not for this one. */
  const leaves = (g: Turn) => g.commit && g.x * g.end > 0;

  function letGo() {
    // One caught on its way to another page still gets there.
    if (touch?.active) drop(0, 0, !!turn?.commit);
    touch = null;
    swallow = false;
    endHint();
  }

  function down(e: PointerEvent) {
    swallow = false;
    if (touch) {
      // A second finger gives the sheet back.
      return letGo();
    }
    if (e.button || opts.drag === false || !opts.pageCount || !W || owns(e, OWN_INPUT)) return;
    const { clientX: x, clientY: y } = e;
    const corner = cornerAt(e, grip());
    touch = {
      id: e.pointerId, x0: x, y0: y, x, y, ...box(), vx: 0, vy: 0, time: e.timeStamp,
      // Alone, a page has no corners to lift next to the spine.
      corner: double || corner === side() ? corner : 0, ox: 0, oy: 0, gain: 1, active: false, caught: false, moved: false,
    };
    if (turn && !turn.hint) {
      // Quick taps must not lose turns.
      swallow = !opts.tapToTurn;
      if (!leaves(turn)) grab(touch);
    }
  }

  function move(e: PointerEvent) {
    const t = touch;
    if (!t || e.pointerId !== t.id) return;
    const mouse = e.pointerType === 'mouse';
    // The button was released where we could not see it.
    if (mouse && !e.buttons) return up(e);
    const dt = Math.max(1, e.timeStamp - t.time) / 1000;
    t.vx = t.vx * 0.6 + ((e.clientX - t.x) / dt) * 0.4;
    t.vy = t.vy * 0.6 + ((e.clientY - t.y) / dt) * 0.4;
    t.x = e.clientX;
    t.y = e.clientY;
    t.time = e.timeStamp;
    const dx = t.x - t.x0;
    const dy = t.y - t.y0;
    const distance = Math.hypot(dx, dy);
    if (distance < (mouse ? 3 : 8)) return;
    t.moved = true;
    if (t.active) return void (swallow = true);
    const steep = Math.abs(dx) < Math.abs(dy) * 0.6;
    if (steep) {
      // Vertical moves need more distance, to keep the click of a button in the corner.
      if (distance < (mouse ? 10 : 16)) return;
      if (!t.corner) return void (swallow = true);
    }
    swallow = true;
    // Sideways, a single page goes where the finger goes, also from a corner.
    const step = ((double || steep) && t.corner ? t.corner : dx < 0 ? 1 : -1) * side();
    const from = pos;
    const was = turn?.hint ? null : turn;
    if (was) {
      // Something else may have started a turn since the finger went down.
      if (!leaves(was)) return grab(t);
      if (!land()) return;
    }
    // With no sheet to turn, what the app asked for meanwhile goes on.
    if (touch !== t || !canGo(step)) {
      touch = null;
      return resume();
    }
    queued = null;
    const y = (t.y0 - t.top) / t.scale;
    const now = pos;
    const gy = y < H * 0.3 ? 0 : y > H * 0.7 ? H : y;
    if (turn && (turn.to !== pos + step || turn.gy !== gy)) settle();
    if (turn) {
      turn.hint = false;
      root.classList.add('ff-turning');
      opts.onTurnStart?.({ from: pagesOf(pos)[0]!, to: turn.page });
    } else begin(pos + step, gy);
    // The app may have gone to another page from onTurnStart.
    if (pos !== now || (turn as Turn | null)?.commit) touch = null;
    const g = turn as Turn | null;
    if (!g || touch !== t) return;
    // The same sheet comes back from where it was.
    if (was && g.to === from) {
      g.x = was.x;
      g.y = g.gy + was.y - was.gy; // its tilt, wherever it is held now
    }
    (returning(g) ? hold : follow)(t);
  }

  function up(e: PointerEvent) {
    const t = touch;
    if (!t || e.pointerId !== t.id) return;
    if (!t.active || !turn) {
      touch = null;
      if (!e.composedPath().includes(book)) endHint();
      return;
    }
    const g = turn;
    const still = e.timeStamp - t.time > 80;
    const vx = still ? 0 : (t.vx / t.scale) * t.gain;
    const vy = still ? 0 : t.vy / t.scale;
    let commit = g.commit;
    // Cancelled, a sheet caught on its way still gets there.
    if (e.type !== 'pointercancel' && t.moved) {
      // The finger decides, not the paper, which lags behind when the phone is busy.
      const to = Math.sign(g.end);
      const travel = ((t.x - t.x0) / t.scale + (FLICK * vx) / t.gain) * to;
      // Alone, the page turns by how far the finger goes, wherever it starts.
      commit = t.caught || travel >= W * (double ? 0.15 : 0.3);
      if (t.caught || double) {
        // Measured with the book where it is when the sheet stands on the spine.
        const x = toPaper(t)[0] + shift - (restShift + shiftOf(g.to)) / 2 + FLICK * vx;
        commit &&= x * to > (double ? 0 : W * -0.35);
      }
    }
    drop(vx, vy, commit);
  }

  function drop(vx: number, vy: number, commit: boolean) {
    touch = null;
    if (turn) release(vx, vy, commit);
  }

  /** Lifts the corner next to the mouse, unless it would cover something clickable. */
  function hint(e: PointerEvent) {
    if (touch || e.pointerType !== 'mouse') return;
    const size = Math.min(88, W * 0.16);
    const active = turn?.hint && !turn.commit ? turn : null;
    const corner = opts.cornerHint === false || opts.drag === false || reduced() || !W ? 0 : cornerAt(e, size);
    if (!corner) return endHint();
    hover = { x: e.clientX, y: e.clientY };
    if (active || turn) return;
    const r = book.getBoundingClientRect();
    const top = e.clientY < r.top + size;
    const to = pos + corner * side();
    const cover = double ? (corner > 0 === side() > 0 ? second(pos) : first(pos)) : pos;
    for (const el of pages.get(cover!)?.el.querySelectorAll(INTERACTIVE) ?? []) {
      const b = el.getBoundingClientRect();
      const across = corner > 0 ? b.right > r.right - size : b.left < r.left + size;
      if (across && (top ? b.top < r.top + size : b.bottom > r.bottom - size)) return;
    }
    begin(to, top ? 0 : H, undefined, true);
    const g = turn!;
    const start = box();
    let previous = 0;
    loop((s) => {
      const k = 1 - Math.exp((previous - s) / 0.095);
      previous = s;
      const edge = Math.sign(g.start);
      const x = ((hover.x - start.left) / start.scale - shift - spine()) * edge;
      const y = (hover.y - start.top) / start.scale;
      g.x += (Math.min(x, W - size * 0.45) * edge - g.x) * k;
      g.y += ((top ? Math.max(y, size * 0.35) : Math.min(y, H - size * 0.35)) - g.y) * k;
      return false;
    });
  }
  let leaving: Turn | null = null;
  function endHint() {
    if (!turn?.hint || leaving === turn || touch) return;
    leaving = turn;
    release(0, 0, false);
  }

  const passive = { signal, passive: true };
  // Anchors and focus can scroll boxes with hidden overflow, where `overflow: clip` is missing.
  stage.addEventListener('scroll', () => stage.scrollTo(0, 0), passive);
  book.addEventListener('pointerdown', down, { signal });
  book.addEventListener('pointermove', hint, passive);
  book.addEventListener('pointerleave', endHint, { signal });
  win.addEventListener('pointermove', move, passive);
  win.addEventListener('pointerup', up, { signal });
  win.addEventListener('pointercancel', up, { signal });
  win.addEventListener('online', reload, { signal });
  // From a corner the sheet lifts in any direction, so the page must not scroll.
  book.addEventListener('touchstart', (e) => {
    brake = !!touch && e.touches.length === 1 && (touch.corner !== 0 || touch.active);
  }, passive);
  book.addEventListener('touchmove', (e) => {
    if ((brake || touch?.active) && e.cancelable) e.preventDefault();
  }, { signal, passive: false });
  // Dragging an image or a link would cancel the gesture.
  book.addEventListener('dragstart', (e) => touch && e.preventDefault(), { signal });
  book.addEventListener('click', (e) => {
    // Keyboard clicks have no detail.
    if (!swallow || !e.detail) return;
    swallow = false;
    e.preventDefault();
    e.stopPropagation();
  }, { signal, capture: true });
  book.addEventListener('click', (e) => {
    if (!opts.tapToTurn || e.defaultPrevented || !e.detail || owns(e, INTERACTIVE)) return;
    const r = book.getBoundingClientRect();
    advance((e.clientX > r.left + r.width / 2 ? 1 : -1) * side());
  }, { signal });
  root.addEventListener('keydown', (e) => {
    if (e.defaultPrevented || e.altKey || e.ctrlKey || e.metaKey || e.shiftKey || owns(e, OWN_INPUT)) return;
    const step = { ArrowRight: side(), ArrowLeft: -side(), PageDown: 1, PageUp: -1 }[e.key];
    const edge = { Home: 0, End: opts.pageCount - 1 }[e.key];
    if (step === undefined && edge === undefined) return;
    e.preventDefault();
    if (e.repeat && turn) return; // one page at a time while the key is held
    if (step !== undefined) advance(step);
    else goTo(edge!);
  }, { signal });

  function decorate() {
    root.setAttribute('aria-label', opts.labels?.book ?? opts.book?.title ?? LABELS.book);
    before.setAttribute('aria-label', text('previous'));
    after.setAttribute('aria-label', text('next'));
    status.setAttribute('aria-live', 'polite');
    bar.dir = opts.direction ?? 'ltr';
    root.classList.toggle('ff-bare', opts.controls === false);
    for (const { retry } of pages.values()) if (retry) retry.textContent = text('retry');
  }

  const observer = new ResizeObserver(() => (size() ? measure() : tell()));
  decorate();
  container.append(root);
  for (const plugin of plugins) {
    const hook = plugin.setup?.({
      root, stage, book, signal, button, letGo, reduced, failed,
      options: () => opts,
      owns: (e, input) => owns(e, OWN_INPUT) || (!input && owns(e, INTERACTIVE)),
      visible: () => pagesOf(pos),
      page: (i) => pages.get(i)?.el,
      resolve: (url) => resolveUrl(url, opts.base),
    });
    if (hook) hooks.push(hook);
  }
  measure();
  observer.observe(stage);

  return {
    get pageIndex() {
      return index;
    },
    get visiblePages() {
      return pagesOf(pos);
    },
    next: (o) => advance(1, o),
    prev: (o) => advance(-1, o),
    goTo,
    update(patch) {
      if (signal.aborted) return;
      const moves = dirty || LAYOUT.some((k) => k in patch && patch[k] !== asked[k]);
      const next = { ...asked, ...patch };
      if (moves) {
        read(next, opts); // a bad option throws before anything changes
        asked = next;
        dirty = true;
        // If the app calls update() when the sheet lands, that one is newer and wins.
        if (turn && !land()) return;
      } else asked = next;
      const old = opts;
      opts = read(asked, old);
      dirty = false;
      if (opts.drag === false) {
        const held = touch && turn && (touch.active || !turn.commit);
        touch = null;
        if (held) release(0, 0, turn!.commit);
      }
      const fresh = opts.renderPage !== old.renderPage;
      if (fresh) rescue(book);
      if (opts.controls === false) rescue(bar);
      if (fresh) for (const i of [...pages.keys()]) unmount(i);
      decorate();
      if (size()) return measure(); // the buttons take room
      if (!moves) {
        for (const [i, { el }] of pages) el.setAttribute('aria-label', label([i]));
        if (!turn) say();
        return tell();
      }
      index = clamp(index);
      pos = spreadOf(index);
      arrange();
      report();
      resume();
    },
    destroy() {
      if (signal.aborted) return;
      life.abort();
      if (turn?.commit) index = turn.page;
      win.cancelAnimationFrame(frame);
      observer.disconnect();
      turn = touch = null;
      for (const i of [...pages.keys()]) unmount(i);
      root.remove();
    },
  };
}
