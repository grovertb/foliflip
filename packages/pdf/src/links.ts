import type { PDFDocumentProxy, PDFPageProxy } from 'pdfjs-dist';

/** From the top left corner, in parts of the page: 0.5 is the middle. */
export interface Place {
  x: number;
  y: number;
  w: number;
  h: number;
}

/** A place of a page that opens an address or goes to another page. */
export interface PdfLink extends Place {
  /** An address, or the index of a page. */
  to: string | number;
  label: string;
  /** Where its words are, one place for each line, when the file says it. */
  lines: Place[];
}

const HIDDEN = 2; // a flag of the PDF format

/** The links that can be used, measured on the page as it is seen: turned and cut. */
export async function readLinks(pdf: Pick<PDFDocumentProxy, 'numPages' | 'getDestination' | 'getPageIndex'>, page: PDFPageProxy): Promise<PdfLink[]> {
  const view = page.getViewport({ scale: 1 });
  /** A point of the file. Outside the page, the nearest one of its edge. */
  const point = (x: number, y: number) =>
    view.convertToViewportPoint(x, y).map((v, i) => Math.min(1, Math.max(0, v / (i ? view.height : view.width)))) as [number, number];
  /** Between two opposite corners. */
  const place = (x1: number, y1: number, x2: number, y2: number): Place => {
    const [a, b] = point(x1, y1);
    const [c, d] = point(x2, y2);
    return { x: Math.min(a, c), y: Math.min(b, d), w: Math.abs(a - c), h: Math.abs(b - d) };
  };
  const links = await Promise.all(
    (await page.getAnnotations()).map(async ({ subtype, annotationFlags, rect, url, dest, contentsObj, overlaidText, quadPoints: quads }) => {
      if (subtype !== 'Link' || annotationFlags & HIDDEN) return;
      const whole = place(rect[0], rect[1], rect[2], rect[3]);
      if (!whole.w || !whole.h) return;
      const lines: Place[] = [];
      // Four corners for each line. PDF.js gives the top left one first and the bottom right one last.
      for (let i = 0; i < quads?.length; i += 8) {
        const line = place(quads[i], quads[i + 1], quads[i + 6], quads[i + 7]);
        if (line.w && line.h) lines.push(line);
      }
      const at = { ...(lines[1] ? whole : (lines[0] ?? whole)), lines };
      // What its author says, or the words under it.
      const name = contentsObj?.str.trim() || overlaidText?.trim();
      if (url) return /^(https?|mailto|tel):/i.test(url) ? { to: url as string, label: name || url, ...at } : undefined;
      // A page by its name, or a list that begins with it.
      const target = (typeof dest === 'string' ? await pdf.getDestination(dest).catch(() => null) : dest)?.[0];
      const to: number = Number.isInteger(target) ? target : await pdf.getPageIndex(target).catch(() => -1);
      return to >= 0 && to < pdf.numPages ? { to, label: name || `#${to + 1}`, ...at } : undefined;
    }),
  );
  return links.filter((link) => !!link);
}
