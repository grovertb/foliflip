import { createFlipBook } from './lib/foliflip.min.js';

const $ = (s, root = document) => root.querySelector(s);
const t = JSON.parse($('#strings').textContent);
const fill = (s, values) => s.replace(/\{(\w)\}/g, (_, k) => values[k]);
const labels = { previous: t.prev, next: t.next, zoomIn: t.zoomIn, zoomOut: t.zoomOut, retry: t.retry };

/* The opening: four sheets of live HTML, as large as the window lets them. */
const frame = $('.frame');
const box = $('#sheets');
const first = $('.first .sheet');
const kept = { text: null, paper: 'lilac' };
const ratio = () => frame.clientWidth / frame.clientHeight;
let shape = ratio();
box.replaceChildren();
const sheets = createFlipBook(box, {
  pageCount: 4,
  pageAspectRatio: shape,
  spread: 'single',
  controls: false,
  labels: { ...labels, book: t.book, pages: (n, total) => fill(t.pages, { n: n[0], t: total }) },
  renderPage(i, element) {
    if (!i) return void element.append(first);
    element.append($(`#sheet-${i + 1}`).content.cloneNode(true));
    if (i === 1) typing(element);
  },
  onPageChange: count,
  onTurnStart: ({ from, to }) => ((touched = true), tint(Math.min(from, to))),
  onTurnEnd: ({ pageIndex }) => tint(pageIndex),
});
let touched = false;
new ResizeObserver(() => {
  if (frame.clientHeight && Math.abs(ratio() - shape) > 0.001) sheets.update({ pageAspectRatio: (shape = ratio()) });
}).observe(frame);

/** The back of a sheet has a paler tone of its paper. */
function tint(i) {
  const paper = ['canary', kept.paper, 'viridian', 'tomato'][i];
  box.style.setProperty('--ff-paper', { canary: '#ffe59a', lilac: '#e2d8fc', sky: '#d6f0fc', tomato: '#ffc0b1', viridian: '#e6f3e4' }[paper]);
}

function typing(element) {
  const input = $('input[type=text]', element);
  const sheet = $('.sheet', element);
  const paint = () => (sheet.className = `sheet two ${kept.paper}`);
  if (kept.text !== null) input.value = kept.text;
  for (const radio of element.querySelectorAll('[name=paper]')) radio.checked = radio.value === kept.paper;
  paint();
  input.oninput = () => (kept.text = input.value);
  element.addEventListener('change', (e) => {
    if (e.target.name === 'paper') (kept.paper = e.target.value), paint(), tint(1);
  });
}

const turner = $('.turner');
function count() {
  const page = sheets.pageIndex;
  tint(page);
  $('output', turner).textContent = `${page + 1} / 4`;
  const [back, on] = turner.querySelectorAll('button');
  back.setAttribute('aria-disabled', page === 0);
  on.setAttribute('aria-disabled', page === 3);
}
turner.onclick = (e) => {
  const by = e.target.closest('button')?.dataset.turn;
  if (by) by > 0 ? sheets.next() : sheets.prev();
};
box.addEventListener('click', (e) => {
  if (e.target.closest('[data-first]')) sheets.goTo(0);
});
turner.hidden = false;
count();

/* Until somebody turns a sheet, the corner lifts now and then, as it does under a mouse. */
let inView = true;
let moved = 0;
new IntersectionObserver(([it]) => (inView = it.isIntersecting)).observe(frame);
addEventListener('pointermove', (e) => e.isTrusted && (moved = performance.now()), { passive: true });
function peek() {
  if (touched) return;
  setTimeout(peek, 4200);
  if (!inView || document.hidden || performance.now() - moved < 1200) return;
  const r = $('.ff-book', box).getBoundingClientRect();
  const at = (x, y) => $('.ff-book', box).dispatchEvent(new PointerEvent('pointermove', { bubbles: true, pointerType: 'mouse', clientX: r.right - x, clientY: r.bottom - y }));
  at(4, 4);
  const size = Math.min(80, r.width * 0.15);
  setTimeout(() => touched || at(size, size * 0.7), 60);
}
setTimeout(peek, 900);

/* The catalogue, once it is near. */
const place = $('#shop');
let shop;
const near = new IntersectionObserver(([it]) => it.isIntersecting && open(), { rootMargin: '600px' });
near.observe(place);
async function open() {
  near.disconnect();
  shop ??= (async () => {
    const url = '/catalogue/book.json';
    const [{ hotspots }, { zoom }, book] = await Promise.all([import('./lib/hotspots.min.js'), import('./lib/zoom.min.js'), fetch(url).then((r) => r.json())]);
    place.lang = 'es';
    return createFlipBook(place, {
      book,
      baseUrl: url,
      initialPageIndex: innerWidth < 900 ? 0 : 3,
      plugins: [zoom(), hotspots()],
      labels: { ...labels, book: t.shop.book, pages: (n, total) => (n.length > 1 ? fill(t.pair, { a: n[0], b: n[1], t: total }) : fill(t.single, { n: n[0], t: total })) },
      onHotspotTap: ({ hotspot }) => hotspot.data && add(hotspot.data),
    });
  })();
  return shop;
}
const order = new Map();
let quiet;
const money = (n) => `S/\u00a0${n.toFixed(2)}`;
function add(item) {
  order.set(item.sku, { ...item, units: (order.get(item.sku)?.units ?? 0) + 1 });
  const sum = draw();
  const said = $('.said');
  said.textContent = fill(t.shop.added, { x: item.nombre, s: money(sum) });
  said.classList.add('on');
  clearTimeout(quiet);
  quiet = setTimeout(() => said.classList.remove('on'), 3500);
}
function draw() {
  const lines = [...order.values()];
  $('.order ul').replaceChildren(...lines.map((x) => {
    const li = document.createElement('li');
    li.append(Object.assign(document.createElement('span'), { textContent: `${x.units} ${x.nombre}`, lang: 'es' }), Object.assign(document.createElement('span'), { textContent: money(x.units * x.precio) }));
    return li;
  }));
  const none = !lines.length;
  $('.order [data-empty]').hidden = !none;
  $('.order [data-go]').hidden = !none;
  $('.order [data-clear]').hidden = none;
  const total = lines.reduce((n, x) => n + x.units * x.precio, 0);
  const sum = $('.order .sum');
  sum.hidden = none;
  sum.replaceChildren(Object.assign(document.createElement('span'), { textContent: 'Total' }), Object.assign(document.createElement('span'), { textContent: money(total) }));
  return total;
}
$('.order [data-go]').onclick = async () => {
  (await open()).goTo(4);
  place.scrollIntoView({ block: 'center' });
};
$('.order [data-clear]').onclick = () => {
  order.clear();
  clearTimeout(quiet);
  $('.said').classList.remove('on');
  $('.said').textContent = '';
  draw();
  $('.order [data-go]').focus();
};

/* Tabs of the code */
const tabs = [...document.querySelectorAll('[role=tab]')];
const panel = (tab) => document.getElementById(tab.getAttribute('aria-controls'));
const copy = $('[data-copy]');
function show(tab) {
  for (const it of tabs) {
    it.setAttribute('aria-selected', it === tab);
    it.tabIndex = it === tab ? 0 : -1;
    panel(it).hidden = it !== tab;
  }
  copy.textContent = t.copy;
}
$('[role=tablist]').onclick = (e) => e.target.role === 'tab' && show(e.target);
$('[role=tablist]').onkeydown = (e) => {
  const step = { ArrowRight: 1, ArrowLeft: -1 }[e.key];
  if (!step) return;
  const to = tabs[(tabs.indexOf(e.target) + step + tabs.length) % tabs.length];
  show(to);
  to.focus();
};
show(tabs[0]);
copy.hidden = false;
copy.onclick = async () => {
  try {
    await navigator.clipboard.writeText(panel(tabs.find((x) => x.ariaSelected === 'true')).textContent.trim());
    copy.textContent = t.copied;
  } catch {
    copy.textContent = t.failed;
  }
};

console.log('%cBLANNI%c Site by blanni.com', 'background:#28164A;color:#9BEAE6;padding:3px 8px;font-weight:700', '');
