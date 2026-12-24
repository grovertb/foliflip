import { createFlipBook } from '/dist/foliflip.min.js';

const $ = (s) => document.querySelector(s);
const query = new URLSearchParams(location.search);
const pageCount = Number(query.get('pages') ?? 16);

const shapes = ['M30 70V35l20-12 20 12v35z', 'M25 60h50M35 60V30h30v30', 'M50 20l22 50H28z', 'M30 30h40v40H30zM40 40h20v20H40z'];
const names = ['Hammer drill 13 mm', 'Wrench set x12', 'Tape measure 5 m', 'Claw hammer', 'Aluminium level', 'Masonry bit', 'Work gloves', 'Rechargeable lamp'];
let order = 0;

function renderPage(i, element, { signal }) {
  if (i === 0 || i === pageCount - 1) {
    element.innerHTML = `<div class="cover"><p>Example catalogue</p><h1>${i ? 'Thank you' : 'Tools'}</h1><p>${i ? 'The end' : 'Lift a corner to start'}</p></div>`;
    return;
  }
  const items = [0, 1, 2, 3].map((k) => {
    const n = i * 4 + k;
    return `<div class="item"><svg viewBox="0 0 100 90" aria-hidden="true"><path d="${shapes[n % 4]}" fill="none" stroke="#0b4a3a" stroke-width="5" stroke-linejoin="round"/></svg><b>${names[n % 8]}</b><span>Code ${1000 + n}</span><button>$ ${(19.9 + n * 7).toFixed(2)}<span>Add</span></button></div>`;
  });
  element.innerHTML = `<div class="list"><h2>Tools, page ${i + 1}</h2>${items.join('')}</div>`;
  element.addEventListener('click', (e) => {
    if (e.target.closest('button')) $('#order').textContent = `Order: ${++order}`;
  }, { signal });
}

const log = [];
let landed;
const viewer = createFlipBook($('#viewer'), {
  pageCount,
  renderPage,
  initialPageIndex: Number(query.get('page') ?? 0),
  spread: query.get('spread') ?? 'auto',
  direction: query.get('dir') ?? 'ltr',
  cover: query.get('cover') !== '0',
  tapToTurn: query.has('tap'),
  controls: query.get('controls') !== '0',
  onPageChange: (e) => log.push(['page', e.pageIndex, ...e.visiblePages]),
  onTurnStart: (e) => log.push(['start', e.from, e.to]),
  onTurnEnd: (e) => {
    log.push(['end', e.pageIndex, e.completed]);
    landed?.();
  },
});

/** Turns pages by itself and sums up the time between frames. */
async function measure(turns = 10) {
  const frames = [];
  let previous = 0;
  let running = true;
  const count = (t) => {
    if (previous) frames.push(t - previous);
    previous = t;
    if (running) requestAnimationFrame(count);
  };
  $('#result').textContent = 'Measuring, do not touch the page…';
  requestAnimationFrame(count);
  for (let i = 0, step = 1; i < turns; i++) {
    if (step > 0 ? viewer.visiblePages.includes(pageCount - 1) : viewer.visiblePages.includes(0)) step = -step;
    await new Promise((done) => {
      landed = done;
      if (step > 0) viewer.next();
      else viewer.prev();
    });
  }
  landed = undefined;
  // The landing frames are the heaviest: count the last one too.
  for (let i = 0; i < 3; i++) await new Promise(requestAnimationFrame);
  running = false;
  const sorted = [...frames].sort((a, b) => a - b);
  const at = (p) => sorted[Math.min(sorted.length - 1, Math.floor(sorted.length * p))];
  const result = { frames: frames.length, hz: Math.round(1000 / at(0.5)), p95: +at(0.95).toFixed(1), worst: +sorted.at(-1).toFixed(1), lost: +((100 * frames.filter((d) => d > 25).length) / frames.length).toFixed(1) };
  $('#result').textContent = `${result.hz} Hz · 95%: ${result.p95} ms · worst: ${result.worst} ms · lost: ${result.lost}%`;
  return result;
}
$('#measure').onclick = () => measure();
window.example = { viewer, log, measure, createFlipBook, renderPage };
