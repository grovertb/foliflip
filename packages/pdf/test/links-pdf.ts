/** A PDF with links, for the tests. Its text has no accents: every character is a byte. */
export function linksPdf(): string {
  const parts: string[] = [];
  /** Adds an object and returns its number. */
  const add = (body: string) => parts.push(body);
  const stream = (body: string) => add(`<< /Length ${body.length} >>\nstream\n${body}\nendstream`);
  const words = (x: number, y: number, text: string) => `BT /F 24 Tf ${x} ${y} Td (${text}) Tj ET\n`;
  const link = (rect: string, more: string) => `<< /Type /Annot /Subtype /Link /Border [0 0 0] /Rect [${rect}] ${more} >>`;
  const uri = (address: string) => `/A << /S /URI /URI (${address}) >>`;
  const [CATALOG, TREE, FONT, FIRST] = [1, 2, 3, 4];
  /** Objects of a page: itself and its text. */
  const page = (n: number) => FIRST + (n - 1) * 2;

  /** The parts of a link that fill its lines: left, bottom, right and top of each one. */
  const quads = (...lines: number[][]) => `/QuadPoints [${lines.map(([l, b, r, t]) => `${l} ${t} ${r} ${t} ${l} ${b} ${r} ${b}`).join(' ')}]`;

  const pages: [box: string, text: string, links: string[]][] = [
    // The index, 600 x 840.
    ['/MediaBox [0 0 600 840]', words(60, 756, 'Chapter one') + words(60, 672, 'Chapter two') + words(60, 588, 'The shop'), [
      link('60 744 300 786', `/Dest [${page(3)} 0 R /Fit]`),
      link('60 660 300 702', '/Dest (two)'),
      link('60 576 300 618', uri('https://shop.test/rice?a=1')),
      link('60 492 300 534', `/Contents (Write to us) ${uri('mailto:hello@shop.test')}`),
      link('60 408 300 450', uri('tel:+511234567')),
      link('60 324 300 366', '/A << /S /GoTo /D [3 /Fit] >>'),
      // None of these can be used.
      link('60 240 300 282', uri('ftp://shop.test/file')),
      link('60 240 300 282', '/A << /S /JavaScript /JS (app.alert\\(1\\)) >>'),
      link('60 240 300 282', uri('javascript:alert\\(1\\)')),
      link('60 240 300 282', uri('file:///etc/passwd')),
      link('60 240 300 282', '/Dest (nowhere)'),
      link('60 240 300 282', '/Dest [99 /Fit]'),
      link('60 240 300 282', `/F 2 ${uri('https://hidden.test/')}`),
      link('700 240 800 282', uri('https://outside.test/')),
    ]],
    // Wide, so it is centered in the sheet.
    ['/MediaBox [0 0 840 600]', '', [link('0 300 420 600', uri('https://wide.test/'))]],
    // Turned a quarter: it is seen as 600 x 840.
    ['/MediaBox [0 0 840 600] /Rotate 90', '', [link('0 0 84 60', uri('https://turned.test/'))]],
    // Cut: only 600 x 840 from 100, 100 is seen, and half of its link.
    ['/MediaBox [0 0 900 1200] /CropBox [100 100 700 940]', '', [link('40 100 160 184', uri('https://cut.test/'))]],
    // At the edge, where a drag begins.
    ['/MediaBox [0 0 600 840]', '', [link('360 336 600 504', uri('https://edge.test/')), link('0 336 240 504', '/Dest [0 /Fit]')]],
    ['/MediaBox [0 0 600 840]', '', []],
    // The second link begins after the first one, in its line, and ends in the next one.
    ['/MediaBox [0 0 600 840]', '', [
      link('60 696 140 720', uri('https://first.test/')),
      link('60 660 400 720', `${quads([200, 696, 400, 720], [60, 660, 160, 684])} ${uri('https://split.test/')}`),
      link('60 540 400 600', `${quads([200, 576, 400, 600], [60, 540, 160, 564])} /Dest [0 /Fit]`),
      // One line, smaller than its rectangle.
      link('60 420 400 480', `${quads([60, 456, 360, 480])} ${uri('https://line.test/')}`),
      // The foot of the page, from side to side.
      link('0 0 600 60', uri('https://foot.test/')),
    ]],
  ];
  add(`<< /Type /Catalog /Pages ${TREE} 0 R /Names << /Dests << /Names [(two) [${page(5)} 0 R /XYZ 0 840 0]] >> >> >>`);
  add(`<< /Type /Pages /Count ${pages.length} /Kids [${pages.map((_, i) => `${page(i + 1)} 0 R`).join(' ')}] >>`);
  add('<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>');
  for (const [box, text, links] of pages) {
    const n = parts.length + 1;
    add(`<< /Type /Page /Parent ${TREE} 0 R ${box} /Resources << /Font << /F ${FONT} 0 R >> >> /Contents ${n + 1} 0 R /Annots [${links.join('\n')}] >>`);
    stream(text);
  }

  let file = '%PDF-1.7\n';
  const starts = parts.map((body, i) => {
    const start = file.length;
    file += `${i + 1} 0 obj\n${body}\nendobj\n`;
    return start;
  });
  const table = file.length;
  file += `xref\n0 ${parts.length + 1}\n0000000000 65535 f \n${starts.map((s) => `${String(s).padStart(10, '0')} 00000 n \n`).join('')}`;
  return `${file}trailer\n<< /Size ${parts.length + 1} /Root ${CATALOG} 0 R >>\nstartxref\n${table}\n%%EOF\n`;
}
