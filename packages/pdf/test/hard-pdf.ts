// Files that are hard to open, for the tests. Every character is a byte: read them as latin1.

/** Puts the objects one after another, the catalog first, with their table. */
function file(parts: string[], trailer = ''): string {
  let out = '%PDF-1.7\n';
  const starts = parts.map((body, i) => {
    const start = out.length;
    out += `${i + 1} 0 obj\n${body}\nendobj\n`;
    return start;
  });
  const table = out.length;
  out += `xref\n0 ${parts.length + 1}\n0000000000 65535 f \n${starts.map((s) => `${String(s).padStart(10, '0')} 00000 n \n`).join('')}`;
  return `${out}trailer\n<< /Size ${parts.length + 1} /Root 1 0 R ${trailer} >>\nstartxref\n${table}\n%%EOF\n`;
}
const stream = (body: string) => `<< /Length ${body.length} >>\nstream\n${body}\nendstream`;
const FONT = '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>';
const words = (x: number, y: number, text: string, size = 24) => `BT /F ${size} Tf ${x} ${y} Td (${text}) Tj ET\n`;

export interface HardPage {
  width: number;
  height: number;
  text?: string;
  /** What draws the page, instead of its text. */
  content?: string;
  links?: string[];
}
/** The number of the object of a page, from 0. */
const PAGE = (i: number) => 4 + i * 2;

export function pagesPdf(pages: HardPage[]): string {
  const parts = ['<< /Type /Catalog /Pages 2 0 R >>', `<< /Type /Pages /Count ${pages.length} /Kids [${pages.map((_, i) => `${PAGE(i)} 0 R`).join(' ')}] >>`, FONT];
  for (const [i, { width, height, text = `Page ${i + 1}`, content = words(20, height - 40, text), links = [] }] of pages.entries())
    parts.push(
      `<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${width} ${height}] /Resources << /Font << /F 3 0 R >> >> /Contents ${PAGE(i) + 1} 0 R /Annots [${links.join('\n')}] >>`,
      stream(content),
    );
  return file(parts);
}

/** An index in the first page, with a link to every page. */
export function longPdf(count: number): string {
  const lines = Array.from({ length: count }, (_, i) => ({ x: 20 + (i % 5) * 115, y: 800 - Math.floor(i / 5) * 13, i }));
  return pagesPdf(
    Array.from({ length: count }, (_, i) => ({
      width: 600,
      height: 840,
      ...(!i && {
        content: lines.map(({ x, y, i }) => words(x, y, `Item ${i + 1}`, 9)).join(''),
        links: lines.map(({ x, y, i }) => `<< /Type /Annot /Subtype /Link /Border [0 0 0] /Rect [${x} ${y - 2} ${x + 100} ${y + 9}] /Dest [${PAGE(i)} 0 R /Fit] >>`),
      }),
    })),
  );
}

export const emptyPdf = () => pagesPdf([]);

/** One page that asks for the password "rice". It is written already locked, with the oldest protection of the format. */
export const lockedPdf = () =>
  file(
    [
      '<< /Type /Catalog /Pages 2 0 R >>',
      '<< /Type /Pages /Count 1 /Kids [4 0 R] >>',
      FONT,
      '<< /Type /Page /Parent 2 0 R /MediaBox [0 0 600 840] /Resources << /Font << /F 3 0 R >> >> /Contents 5 0 R >>',
      stream(Buffer.from('78aa24e4f17ddd276793a9c3c5ee53b1cd8a3fffb1745b23a5a6f4d4cd4c303c2269033f78', 'hex').toString('latin1')),
      '<< /Filter /Standard /V 1 /R 2 /P -4 /O <93f20f5319662a774442fb072e3d9f19e9d130ec09a4d0061e78fe920f7ab62f> /U <62adeb50e885d0af20cc5fd0874f2803d4c738e5f30cf6d71b1a73bf8e295baa> >>',
    ],
    '/Encrypt 6 0 R /ID [<07070707070707070707070707070707> <07070707070707070707070707070707>]',
  );
