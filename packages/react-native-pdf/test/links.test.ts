import { expect, it } from 'vitest';
import { readLinks, type NativeLink } from '../src/links.ts';

const read = (links: NativeLink[]) => readLinks(JSON.stringify(links), 5);
const line: NativeLink['lines'][number] = [0.25, 0.5, 0.75, 1];

it('keeps the web, mail, telephone and pages of the file', () => {
  const to = ['https://a.pe/', 'HTTP://a.pe/', 'mailto:a@a.pe', 'tel:+51', 0, 4];
  const not = ['ftp://a.pe/', 'javascript:alert(1)', 'file:///etc/passwd', 'intent://a', ' https://a.pe/', '', -1, 5];
  expect(read([...to, ...not].map((it) => ({ to: it, lines: [line] }))).map((it) => it.to)).toEqual(to);
});
it('completes an address without its start, as the web version', () => {
  expect(read(['www.a.pe/x', 'www.a', 'a.pe/x.y'].map((to) => ({ to, lines: [line] })))).toMatchObject([{ to: 'http://www.a.pe/x', label: 'http://www.a.pe/x' }]);
});
it('names them by what the phone says, or by where they go', () => {
  expect(read([{ to: 2, label: ' Shop ', lines: [line] }, { to: 2, label: ' ', lines: [line] }, { to: 'tel:1', lines: [line] }]).map((it) => it.label)).toEqual(['Shop', '#3', 'tel:1']);
});
it('cuts them at the edges of the page, and leaves out what is outside or has no size', () => {
  expect(read([{ to: 1, lines: [[-0.5, 0.5, 0.5, 2], [1, 0, 1.5, 1], [0.5, 0.5, 0.5, 0.6]] }, { to: 1, lines: [[1.1, 0, 1.2, 1]] }, { to: 1, lines: [] }])).toEqual([
    { to: 1, label: '#2', places: [{ x: 0, y: 0.5, w: 0.5, h: 0.5 }] },
  ]);
});
