import { createFlipBook } from './lib/foliflip.min.js';
import { hotspots } from './lib/hotspots.min.js';
import { zoom } from './lib/zoom.min.js';

const $ = (s) => document.querySelector(s);
const t = JSON.parse($('#strings').textContent);
const fill = (s, values) => s.replace(/\{(\w)\}/g, (_, k) => values[k]);
const say = (text) => ($('#message').textContent = text);
const place = $('#viewer');
const common = {
  plugins: [zoom()],
  labels: { previous: t.prev, next: t.next, zoomIn: t.zoomIn, zoomOut: t.zoomOut, retry: t.retry, pages: (n, total) => (n.length > 1 ? fill(t.pair, { a: n[0], b: n[1], t: total }) : fill(t.single, { n: n[0], t: total })) },
  onError: (e) => (console.error(e.error), say(fill(t.page, { n: e.pageIndex + 1 }))),
};

let viewer;
let pdf;
let opening;
const url = '/catalogue/book.json';
fetch(url)
  .then((r) => r.json())
  .then((book) => {
    if (pdf) return;
    viewer = createFlipBook(place, { ...common, plugins: [zoom(), hotspots()], onHotspotTap: ({ hotspot }) => hotspot.data && say(fill(t.tapped, { x: hotspot.data.nombre })), labels: { ...common.labels, book: t.sample }, book, baseUrl: url });
  }, console.error);

/** Opens the file in place of what is on the page. It is read here: nothing is sent. */
async function open(file) {
  opening?.abort();
  const mine = (opening = new AbortController());
  say(fill(t.opening, { x: file.name }));
  try {
    const [pdfjs, { openPdf }] = await Promise.all([import('./pdfjs/pdf.min.mjs'), import('./lib/pdf.min.js')]);
    const next = await openPdf(file, { pdfjs, workerSrc: '/pdfjs/pdf.worker.min.mjs', rendererSrc: '/pdfjs/pdf.renderer.min.mjs', assetsUrl: '/pdfjs/', linkTarget: '_blank', signal: mine.signal });
    if (mine.signal.aborted) return void next.close();
    viewer?.destroy();
    pdf?.close();
    pdf = next;
    viewer = createFlipBook(place, { ...common, ...next.source, labels: { ...common.labels, book: file.name } });
    say(fill(next.pageCount === 1 ? t.one : t.ready, { x: file.name, n: next.pageCount }));
    $('[data-choose]').textContent = t.another;
  } catch (error) {
    if (mine.signal.aborted) return;
    console.error(error);
    say(/^password/.test(error.reason) ? t.password : error.reason === 'old-browser' ? t.old : t.bad);
  }
}
$('#file').onchange = (e) => {
  const file = e.target.files[0];
  if (file) open(file);
  e.target.value = '';
};

const drop = $('.drop');
const carries = (e) => e.dataTransfer?.types.includes('Files');
addEventListener('dragover', (e) => {
  if (!carries(e)) return;
  e.preventDefault();
  drop.hidden = false;
});
addEventListener('dragleave', (e) => e.relatedTarget || (drop.hidden = true));
addEventListener('drop', (e) => {
  if (!carries(e)) return;
  e.preventDefault();
  drop.hidden = true;
  const file = e.dataTransfer.files[0];
  if (file) open(file);
});
