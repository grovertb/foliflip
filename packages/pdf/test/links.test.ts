import { getDocument } from 'pdfjs-dist/legacy/build/pdf.mjs';
import { afterAll, beforeAll, expect, it } from 'vitest';
import { readLinks } from '../src/links.ts';
import { linksPdf } from './links-pdf.ts';

let pdf: Awaited<ReturnType<typeof getDocument>['promise']>;
beforeAll(async () => {
  pdf = await getDocument({ data: new TextEncoder().encode(linksPdf()), verbosity: 0 }).promise;
});
afterAll(() => pdf.loadingTask.destroy());
const read = async (n: number) => readLinks(pdf, await pdf.getPage(n));
const place = async (n: number) => (await read(n)).map(({ x, y, w, h }) => [x, y, w, h].map((v) => Math.round(v * 1000) / 1000));

it('finds the links to pages and addresses, and leaves out the rest', async () => {
  expect((await read(1)).map(({ to, label }) => [to, label])).toEqual([
    [2, 'Chapter one'],
    [4, 'Chapter two'],
    ['https://shop.test/rice?a=1', 'The shop'],
    ['mailto:hello@shop.test', 'Write to us'],
    // Without words, its own address or the number of the page.
    ['tel:+511234567', 'tel:+511234567'],
    [3, '#4'],
  ]);
});
it('measures from the top left corner', async () => {
  expect((await place(1))[0]).toEqual([0.1, 0.064, 0.4, 0.05]);
  expect(await place(2)).toEqual([[0, 0, 0.5, 0.5]]);
});
it('follows a page that is turned', async () => {
  // The bottom left corner goes to the top left one.
  expect(await place(3)).toEqual([[0, 0, 0.1, 0.1]]);
});
it('follows a page that is cut, and cuts the link too', async () => {
  expect(await place(4)).toEqual([[0, 0.9, 0.1, 0.1]]);
});
it('knows the lines of a link, and its whole place', async () => {
  const round = (v: { x: number; y: number; w: number; h: number }) => [v.x * 600, v.y * 840, v.w * 600, v.h * 840].map(Math.round);
  const [first, split, , line] = await read(7);
  expect([round(first!), first!.lines.map(round)]).toEqual([[60, 120, 80, 24], []]);
  expect([round(split!), split!.lines.map(round)]).toEqual([[60, 120, 340, 60], [[200, 120, 200, 24], [60, 156, 100, 24]]]);
  // With only one, that is its place.
  expect(round(line!)).toEqual([60, 360, 300, 24]);
});
it('a page can have none', async () => {
  expect(await read(6)).toEqual([]);
});
