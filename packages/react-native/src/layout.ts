// Which pages go where. Pure functions, that also run on the UI thread.

export interface Layout {
  /** Size of one page. The width is 0 until the viewer is measured. */
  W: number;
  H: number;
  double: boolean;
  /** 1 when reading goes left to right, -1 when it goes right to left. */
  side: 1 | -1;
  /** 1 when the first page stands alone. */
  lead: 0 | 1;
  count: number;
}

/** The pages of a turn, by index. */
export interface Roles {
  front: number;
  /** Null when the back is plain paper. */
  back: number | null;
  under: number | null;
  still: number | null;
}

// Each side stays free for the back gesture of Android.
const MARGIN_X = 48;
// Two pages open from the same width as on the web, that has half of that margin.
const WIDE = 700 - 24;
const MARGIN_Y = 16;

/** Size of a page inside a box, and whether two of them fit side by side. */
export function pageSize(width: number, height: number, ratio: number, spread: 'auto' | 'single' | 'double') {
  const w = width - MARGIN_X;
  const h = height - MARGIN_Y;
  if (w <= 0 || h <= 0) return { W: 0, H: 0, double: false };
  const double = spread === 'double' || (spread === 'auto' && w >= WIDE && (w + 24) / h > ratio * 1.35);
  const W = Math.max(1, Math.floor(Math.min(w / (double ? 2 : 1), h * ratio)));
  return { W, H: Math.max(1, Math.round(W / ratio)), double };
}

export function clampPage(i: number, count: number) {
  'worklet';
  return Math.max(0, Math.min(count - 1, Math.trunc(i) || 0));
}

/** Position of a page: a pair when double, the page itself when single. */
export function spreadOf(L: Layout, i: number) {
  'worklet';
  return L.double ? Math.floor((i + L.lead) / 2) : i;
}

/** First page of a position in reading order, or null. */
export function first(L: Layout, k: number) {
  'worklet';
  const i = L.double ? 2 * k - L.lead : k;
  return i >= 0 && i < L.count ? i : null;
}

export function second(L: Layout, k: number) {
  'worklet';
  const i = 2 * k - L.lead + 1;
  return L.double && i >= 0 && i < L.count ? i : null;
}

export function pagesOf(L: Layout, k: number) {
  'worklet';
  return [first(L, k), second(L, k)].filter((i) => i !== null);
}

export function canGo(L: Layout, pos: number, step: number) {
  'worklet';
  return pos + step >= 0 && pos + step <= spreadOf(L, L.count - 1);
}

/** X of the spine inside the book. */
export function spineX(L: Layout) {
  'worklet';
  return L.double || L.side < 0 ? L.W : 0;
}

/** Whether the page lies on the right of the spine. */
export function isRight(L: Layout, i: number) {
  'worklet';
  return L.double ? ((i + L.lead) % 2 === 1) === L.side > 0 : L.side > 0;
}

/** How far the book moves to center a page that is alone in its pair. */
export function shiftOf(L: Layout, k: number) {
  'worklet';
  if (!L.double || !L.count) return 0;
  return Math.round((first(L, k) === null ? -L.side : second(L, k) === null ? L.side : 0) * (L.W / 2));
}

export function rolesOf(L: Layout, pos: number, to: number): Roles {
  'worklet';
  const forward = to > pos;
  if (!L.double) return { front: forward ? pos : to, back: null, under: forward ? to : pos, still: null };
  return forward
    ? { front: second(L, pos)!, back: first(L, to), under: second(L, to), still: first(L, pos) }
    : { front: first(L, pos)!, back: second(L, to), under: first(L, to), still: second(L, pos) };
}

/**
 * Stacking order. Between two turns in the same direction it does not change,
 * so the native views are rarely moved: only when the reader goes back.
 */
export function zOf(L: Layout, i: number, forward: boolean) {
  'worklet';
  if (!L.double) return L.count - i;
  const isFirst = (i + L.lead) % 2 === 0;
  // The page on the back of the sheet goes above the one on its front.
  if (forward) return isFirst ? L.count + i : L.count - i;
  return isFirst ? i : 2 * L.count - i;
}

/** Pages to mount, in reading order: the visible ones and their neighbours, 6 at most. */
export function mountedPages(L: Layout, pos: number, ahead: number | null) {
  const around = ahead === null || Math.abs(ahead - pos) <= 1 ? [pos - 1, pos, pos + 1] : [pos, ahead];
  return around.flatMap((k) => pagesOf(L, k)).sort((a, b) => a - b);
}
