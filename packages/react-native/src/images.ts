import type { BookImage, BookPage } from '@foliflip/fold/book';

/** The smallest image of a page, shown first, and the one for its width in pixels. The second is null when they are the same. */
export function pickImages(images: BookImage[] | undefined, width: number): [BookImage | null, BookImage | null] {
  const list = (images ?? []).filter((i) => i.use !== 'zoom').sort((a, b) => a.width - b.width);
  const low = list[0] ?? null;
  const good = list.find((i) => i.width >= width) ?? list[list.length - 1] ?? null;
  return [low, good === low ? null : good];
}

/** The largest image of a page, or null when it is already shown. */
export function largestImage(images: BookImage[] | undefined, shown: (BookImage | null)[]) {
  const best = [...(images ?? [])].sort((a, b) => b.width - a.width)[0];
  return best && !shown.includes(best) ? best : null;
}

/** Part of the sheet that a page covers. One with other proportions is centered, not stretched. */
export function fitPage(page: BookPage, sheet: BookPage) {
  const ratio = page.width / page.height / (sheet.width / sheet.height);
  return { wide: Math.min(1, ratio), tall: Math.min(1, 1 / ratio) };
}

/** Id of the page a link goes to, or null when it leaves the book. */
export const jumpOf = (href: string | undefined) => (href?.[0] === '#' ? href.slice(1) : null);
