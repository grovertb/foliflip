/** What the phone says of a link: its address, or the index of a page, and the left, top, right and bottom of each of its lines, in parts of the page. */
export interface NativeLink {
  to: string | number;
  label?: string;
  lines: [left: number, top: number, right: number, bottom: number][];
}

export interface Place {
  x: number;
  y: number;
  w: number;
  h: number;
}

export interface PdfLink {
  to: string | number;
  label: string;
  /** One for each line. */
  places: Place[];
}

const inside = (n: number) => Math.min(1, Math.max(0, n));

/** The links that can be used: the web, mail, telephone and pages of the same file. */
export function readLinks(json: string, pageCount: number): PdfLink[] {
  return (JSON.parse(json) as NativeLink[]).flatMap(({ to: found, label, lines }) => {
    // Many files leave out the start of the address. The web version adds the same.
    const to = typeof found === 'string' && /^www\..*\./.test(found) ? `http://${found}` : found;
    if (typeof to === 'string' ? !/^(https?|mailto|tel):/i.test(to) : !(to >= 0 && to < pageCount)) return [];
    const places = lines
      .map(([l, t, r, b]) => ({ x: inside(l), y: inside(t), w: inside(r) - inside(l), h: inside(b) - inside(t) }))
      .filter(({ w, h }) => w > 0 && h > 0);
    return places.length ? { to, label: label?.trim() || (typeof to === 'string' ? to : `#${to + 1}`), places } : [];
  });
}
