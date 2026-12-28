// Reading a book: what web and React Native share without touching the screen.
// Strict with what would break the viewer, tolerant with fields it does not know.

export interface BookImage {
  width: number;
  /** Relative to the JSON, or https. */
  src: string;
  /** "zoom" images are only downloaded when zooming in. */
  use?: 'zoom';
}

export interface Hotspot {
  id: string;
  /** Fractions of the page image, from 0 to 1, measured from its top left. */
  x: number;
  y: number;
  w: number;
  h: number;
  label: string;
  /** https, http, mailto, tel, a relative path, or #id to go to a page of the book. */
  href?: string;
  /** Free data for the app. */
  data?: Record<string, unknown>;
}

export interface BookPage {
  id: string;
  width: number;
  height: number;
  alt?: string;
  /** Plain text of the whole page, for search and screen readers. */
  text?: string;
  blank?: true;
  images?: BookImage[];
  hotspots?: Hotspot[];
}

export interface Book {
  /** The version of the file. */
  format: 1;
  title: string;
  lang?: string;
  direction?: 'ltr' | 'rtl';
  /** In pairs, leaves the first page alone. Default: true. */
  cover?: boolean;
  /** Always in reading order. */
  pages: BookPage[];
}

/** The book is not valid. `path` says where, for example `pages[3].height`. */
export class BookError extends Error {
  readonly path: string;
  constructor(path: string, problem: string) {
    super(`foliflip: ${path || 'the book'} ${problem}`);
    this.name = 'BookError';
    this.path = path;
  }
}

const SCHEMES = ['https', 'http', 'mailto', 'tel'];
const scheme = (url: string) => /^([a-z][a-z0-9+.-]*):/i.exec(url)?.[1]!.toLowerCase();
// Browsers drop some of these characters, so "java\nscript:" would work.
const odd = (url: string) => !url || /^https?:(?!\/\/)/i.test(url) || /[\s\\\u0000-\u001f\u007f]/.test(url) || url.startsWith('//');

/** @internal It can change. Returns the link when its scheme is allowed, or null. */
export function safeHref(href: string): string | null {
  const s = scheme(href);
  return odd(href) || (s && !SCHEMES.includes(s)) ? null : href;
}

/** Resolves a path against the address of the JSON. The URL of React Native does it wrong. */
export function resolveUrl(url: string, base = ''): string {
  if (scheme(url)) return url;
  const [, origin = '', folder = ''] = /^([a-z][a-z0-9+.-]*:\/\/[^/?#]*)?([^?#]*)/i.exec(base)!;
  if (!url || url[0] === '#' || url[0] === '?') return origin + folder + url;
  const whole = url[0] === '/' ? url : folder.slice(0, folder.lastIndexOf('/') + 1) + url;
  const cut = whole.search(/[?#]|$/);
  const out: string[] = [];
  const parts = whole.slice(0, cut).split('/');
  // An absolute path keeps its first slash, however many ".." follow.
  const rooted = !!origin || parts[0] === '';
  if (parts[0] === '') parts.shift();
  parts.forEach((part, i) => {
    const up = part === '..';
    if (up && out.length && out[out.length - 1] !== '..') out.pop();
    else if (up && !rooted) out.push(part);
    else if (!up && part !== '.') out.push(part);
    if (i === parts.length - 1 && (up || part === '.')) out.push('');
  });
  return origin + (rooted ? '/' : '') + out.join('/') + whole.slice(cut);
}

/** Checks a parsed JSON and returns it typed. Throws a BookError with the place of the problem. */
export function parseBook(value: unknown): Book {
  const fail = (path: string, problem: string): never => {
    throw new BookError(path, problem);
  };
  const object = (v: unknown, path: string) =>
    v && typeof v === 'object' && !Array.isArray(v) ? (v as Record<string, unknown>) : fail(path, 'must be an object');
  const list = (v: unknown, path: string, min: number, max: number) =>
    Array.isArray(v) && v.length >= min && v.length <= max ? (v as unknown[]) : fail(path, `must be a list of ${min} to ${max} items`);
  const text = (v: unknown, path: string) => (typeof v === 'string' && v.trim() ? v : fail(path, 'must be a text'));
  const number = (v: unknown, path: string, min: number, max: number) =>
    typeof v === 'number' && v >= min && v <= max ? v : fail(path, `must be a number from ${min} to ${max}`);
  const id = (v: unknown, path: string, used: Set<unknown>) => {
    if (typeof v !== 'string' || !/^[A-Za-z0-9][\w-]{0,63}$/.test(v)) fail(path, 'must have only letters, numbers, - and _');
    if (used.has(v)) fail(path, `is repeated: ${v}`);
    used.add(v);
  };

  const book = object(value, '');
  if (typeof book.format === 'number' && book.format > 1) fail('format', `${book.format} needs a newer version of the viewer`);
  if (book.format !== 1) fail('format', 'must be 1');
  text(book.title, 'title');
  if (book.lang !== undefined) text(book.lang, 'lang');
  if (book.direction !== undefined && book.direction !== 'ltr' && book.direction !== 'rtl') fail('direction', 'must be "ltr" or "rtl"');
  if (book.cover !== undefined && typeof book.cover !== 'boolean') fail('cover', 'must be true or false');

  const ids = new Set<unknown>();
  const jumps: [string, string][] = [];
  list(book.pages, 'pages', 1, 1000).forEach((item, i) => {
    const at = `pages[${i}]`;
    const page = object(item, at);
    id(page.id, `${at}.id`, ids);
    number(page.width, `${at}.width`, 1, 20000);
    number(page.height, `${at}.height`, 1, 20000);
    if (page.text !== undefined && typeof page.text !== 'string') fail(`${at}.text`, 'must be a text');
    if (page.blank === true) {
      if (page.images !== undefined || page.hotspots !== undefined) fail(at, 'is blank, so it cannot have images or hotspots');
      return;
    }
    text(page.alt, `${at}.alt`);

    const widths = new Set<unknown>();
    const images = list(page.images, `${at}.images`, 1, 8).map((raw, j) => {
      const where = `${at}.images[${j}]`;
      const image = object(raw, where);
      const width = number(image.width, `${where}.width`, 16, 4096);
      if (!Number.isInteger(width)) fail(`${where}.width`, 'must be a whole number');
      if (widths.has(width)) fail(`${where}.width`, `is repeated: ${width}`);
      widths.add(width);
      const src = text(image.src, `${where}.src`);
      const s = scheme(src);
      if (odd(src) || src[0] === '#' || (s && s !== 'https')) fail(`${where}.src`, 'must be a relative path or start with https://');
      return image;
    });
    if (images.every((image) => image.use === 'zoom')) fail(`${at}.images`, 'needs one image that is not only for zoom');

    if (page.hotspots === undefined) return;
    const names = new Set<unknown>();
    list(page.hotspots, `${at}.hotspots`, 0, 200).forEach((raw, j) => {
      const where = `${at}.hotspots[${j}]`;
      const spot = object(raw, where);
      id(spot.id, `${where}.id`, names);
      text(spot.label, `${where}.label`);
      const [x, y, w, h] = (['x', 'y', 'w', 'h'] as const).map((k) => number(spot[k], `${where}.${k}`, 0, 1)) as [number, number, number, number];
      if (!w || !h) fail(where, 'has no size');
      // Room for the rounding of decimals.
      if (x + w > 1.000001 || y + h > 1.000001) fail(where, 'goes out of the page');
      if (spot.data !== undefined) object(spot.data, `${where}.data`);
      else if (spot.href === undefined) fail(where, 'needs href or data');
      if (spot.href === undefined) return;
      const href = text(spot.href, `${where}.href`);
      if (!safeHref(href)) fail(`${where}.href`, 'is not an allowed link');
      if (href[0] === '#') jumps.push([href.slice(1), `${where}.href`]);
    });
  });
  // Checked at the end: a link can go to a later page.
  for (const [target, path] of jumps) if (!ids.has(target)) fail(path, `goes to a page that does not exist: ${target}`);
  return value as Book;
}
