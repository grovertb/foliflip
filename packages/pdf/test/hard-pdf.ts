import { createHash } from 'node:crypto';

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

function rc4(key: Buffer, data: Buffer): Buffer {
  const s = Array.from({ length: 256 }, (_, i) => i);
  for (let i = 0, j = 0; i < 256; i++) {
    j = (j + s[i]! + key[i % key.length]!) & 255;
    [s[i], s[j]] = [s[j]!, s[i]!];
  }
  let a = 0;
  let b = 0;
  return data.map((v) => {
    a = (a + 1) & 255;
    b = (b + s[a]!) & 255;
    [s[a], s[b]] = [s[b]!, s[a]!];
    return v ^ s[(s[a]! + s[b]!) & 255]!;
  }) as Buffer;
}
/** One page that asks for a password, with the oldest protection of the format. */
export function lockedPdf(password: string): string {
  const md5 = (...data: Buffer[]) => createHash('md5').update(Buffer.concat(data)).digest();
  const fill = Buffer.from('28BF4E5E4E758A4164004E56FFFA01082E2E00B6D0683E802F0CA9FE6453697A', 'hex');
  const pad = (text: string) => Buffer.concat([Buffer.from(text, 'latin1'), fill]).subarray(0, 32);
  const id = Buffer.alloc(16, 7);
  const owner = rc4(md5(pad('owner')).subarray(0, 5), pad(password));
  const key = md5(pad(password), owner, Buffer.from([0xfc, 0xff, 0xff, 0xff]), id).subarray(0, 5);
  const text = rc4(md5(key, Buffer.from([5, 0, 0, 0, 0])).subarray(0, 10), Buffer.from(words(20, 800, 'Secret'), 'latin1')).toString('latin1');
  return file(
    [
      '<< /Type /Catalog /Pages 2 0 R >>',
      '<< /Type /Pages /Count 1 /Kids [4 0 R] >>',
      FONT,
      '<< /Type /Page /Parent 2 0 R /MediaBox [0 0 600 840] /Resources << /Font << /F 3 0 R >> >> /Contents 5 0 R >>',
      stream(text),
      `<< /Filter /Standard /V 1 /R 2 /P -4 /O <${owner.toString('hex')}> /U <${rc4(key, fill).toString('hex')}> >>`,
    ],
    `/Encrypt 6 0 R /ID [<${id.toString('hex')}> <${id.toString('hex')}>]`,
  );
}
