import { page } from './layout.mjs';
import { REPO } from './text.mjs';

const guide = (t, id) => (t.lang === 'es' ? { page: '/docs/es/migrar-desde-page-flip/', react: '/docs/es/migrar-desde-react-pageflip/', rn: '/docs/es/react-native/', flutter: '/docs/es/flutter/' } : { page: '/docs/migrate/page-flip/', react: '/docs/migrate/react-pageflip/', rn: '/docs/react-native/', flutter: '/docs/flutter/' })[id];

export function home(t, highlight) {
  const papers = Object.entries(t.papers).map(([id, name], i) => `<label class="${id}"><input type="radio" name="paper" value="${id}"${i ? '' : ' checked'}><span>${name}</span></label>`).join('');
  const code = {
    html: ['ts', `// <div id="viewer" style="height: 80vh"></div>
import { createFlipBook } from 'foliflip';
import 'foliflip/style.css';

createFlipBook(document.querySelector('#viewer')!, {
  pageCount: 8,
  renderPage(i, element) {
    element.innerHTML = \`
      <h2>Page \${i + 1}</h2>
      <button>Buy</button>\`;
  },
});`],
    book: ['ts', `import { createFlipBook } from 'foliflip';
import { hotspots } from 'foliflip/hotspots';
import 'foliflip/style.css';

const url = '/catalogue/book.json';

createFlipBook(document.querySelector('#viewer')!, {
  book: await (await fetch(url)).json(),
  baseUrl: url,
  plugins: [hotspots()],
  onHotspotTap: ({ hotspot }) => add(hotspot.data),
});`],
    react: ['tsx', `import { FlipBook } from '@foliflip/react';
import 'foliflip/style.css';

export const Catalogue = () => (
  <FlipBook
    style={{ height: '80vh' }}
    pageCount={12}
    renderPage={(i) => <Product number={i} />}
  />
);`],
    pdf: ['ts', `import { createFlipBook } from 'foliflip';
import { openPdf } from '@foliflip/pdf';
import 'foliflip/style.css';

const pdf = await openPdf(file, {
  workerSrc: '/pdfjs/pdf.worker.min.mjs',
  rendererSrc: '/pdfjs/pdf.renderer.min.mjs',
  assetsUrl: '/pdfjs/',
});
createFlipBook(element, pdf.source);`],
  };
  const ids = Object.keys(code);
  const fan = [
    ['fold', '@foliflip/fold', '0.8', '/docs/packages/fold/'], ['css', 'style.css', '1', '/docs/options/#styles'], ['spots', 'hotspots', '0.7', '/docs/books/'],
    ['viewer', 'foliflip', '9.5', '/docs/packages/web/'],
    ['zoom', 'zoom', '3.4', '/docs/packages/web/#zoom'], ['react', '@foliflip/react', '2', '/docs/packages/react/'], ['pdf', '@foliflip/pdf', '4', '/docs/packages/pdf/'],
  ].map(([id, name, kb, href]) => `<li class="${id}"><a href="${href}"><b>${kb}<small> ${t.fan.unit}</small></b><strong>${name}</strong><span>${t.items[id]}</span></a></li>`).join('');
  const strings = { book: t.book, prev: t.prev, next: t.next, pages: t.pages, pair: t.pair, single: t.single, shop: t.shop, zoomIn: t.d.zoomIn, zoomOut: t.d.zoomOut, retry: t.d.retry, copied: t.code.copied, copy: t.code.copy, failed: t.code.failed };

  const body = `<main id="content">
<section class="opening">
  <div class="frame"><div id="sheets"><div class="first">
    <div class="sheet canary one">
      <h1>${t.s1.h}</h1>
      <p>${t.s1.p}</p>
      <p class="actions"><a class="button" href="${t.demo}">${t.s1.pdf}</a><a class="link" href="${t.docs}">${t.s1.docs}</a></p>
      <p class="pull" aria-hidden="true"><span>${t.pull}</span><svg viewBox="0 0 90 60"><path d="M4 8c30-8 62 4 74 40M62 40l17 11 7-19"/></svg></p>
    </div>
  </div></div></div>
  <div class="turner" hidden><button type="button" data-turn="-1" aria-label="${t.prev}"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="m15 5-7 7 7 7"/></svg></button><output></output><button type="button" data-turn="1" aria-label="${t.next}"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="m9 5 7 7-7 7"/></svg></button></div>
</section>
<template id="sheet-2"><div class="sheet two lilac">
  <h2>${t.s2.h}</h2>
  <label class="typed"><span>${t.s2.label}</span><input type="text" maxlength="18" autocomplete="off" spellcheck="false" value="${t.s2.value}"></label>
  <fieldset class="papers"><legend>${t.s2.paper}</legend>${papers}</fieldset>
  <p>${t.s2.p}</p>
</div></template>
<template id="sheet-3"><div class="sheet three"><img src="/photos/fruit.webp" srcset="/photos/fruit-640.webp 640w, /photos/fruit.webp 1024w" sizes="100vw" width="1024" height="1536" alt="" draggable="false"><div><h2>${t.s3.h}</h2><p>${t.s3.p}</p></div></div></template>
<template id="sheet-4"><div class="sheet four tomato">
  <h2>${t.s4.h}</h2><p>${t.s4.p}</p>
  <p class="actions"><a class="button" href="${t.demo}">${t.s1.pdf}</a><button class="link" type="button" data-first>${t.s4.again}</button></p>
</div></template>

<section class="shop viridian">
  <h2>${t.shop.h}</h2><p class="lead">${t.shop.p}</p>
  <div id="shop"></div><p class="said" role="status"></p>
  <div class="order"><h3>${t.shop.order}</h3><p data-empty>${t.shop.empty}</p><ul></ul><p class="sum" hidden></p><div><button class="link" type="button" data-go>${t.shop.go}</button><button class="link" type="button" data-clear hidden>${t.shop.clear}</button></div></div>
</section>

<section class="code sky">
  <div class="say"><h2>${t.code.h}</h2><p>${t.code.p}</p><p>${t.code.soon} <a href="${REPO}#development">${t.code.source}</a></p><p>${t.code.then}</p><pre class="install"><code>npm install foliflip</code></pre></div>
  <div class="tabs"><div role="tablist" aria-label="${t.code.h}">${ids.map((id, i) => `<button type="button" role="tab" id="tab-${id}" aria-controls="code-${id}" aria-selected="${!i}"${i ? ' tabindex="-1"' : ''}>${t.code.tabs[id]}</button>`).join('')}</div>
  ${ids.map((id, i) => `<div role="tabpanel" id="code-${id}" aria-labelledby="tab-${id}"${i ? ' class="later"' : ''}>${highlight(...code[id])}</div>`).join('')}
  <div class="under"><button class="link" type="button" data-copy hidden>${t.code.copy}</button><a class="link" href="/docs/options/">${t.code.more}</a></div></div>
</section>

<section class="fan lilac">
  <div><h2>${t.fan.h}</h2><p class="lead">${t.fan.p}</p></div>
  <ul>${fan}</ul>
  <p class="note">${t.fan.note}</p>
</section>

<section class="limits canary">
  <h2>${t.limits.h}</h2>
  <ul class="yes">${t.limits.yes.map((x) => `<li><svg viewBox="0 0 24 24" aria-hidden="true"><path d="m4 13 5 5L20 6"/></svg>${x}</li>`).join('')}</ul>
  <dl class="no">${t.limits.no.map(([a, b, href]) => `<div><dt>${a}</dt><dd><a href="${href}">${b}</a></dd></div>`).join('')}</dl>
  <div class="move"><p>${t.limits.move}</p><p class="actions"><a class="link" href="${guide(t, 'page')}">${t.limits.move1}</a><a class="link" href="${guide(t, 'react')}">${t.limits.move2}</a></p><p>${t.limits.mobile}</p><p class="actions"><a class="link" href="${guide(t, 'rn')}">${t.limits.rn}</a><a class="link" href="${guide(t, 'flutter')}">${t.limits.flutter}</a></p><p>${t.limits.native}</p></div>
</section>

<section class="end tomato">
  <h2>${t.end.h}</h2><p>${t.end.p}</p>
  <p class="actions"><a class="button" href="${t.demo}">${t.end.pdf}</a><a class="link" href="${REPO}">${t.end.star}</a></p>
</section>
</main>
<script type="application/json" id="strings">${JSON.stringify(strings).replaceAll('<', '\\u003c')}</script>`;
  return page({ t, path: t.home, alternate: t.lang === 'en' ? '/es/' : '/', title: t.title, description: t.description, body, scripts: ['/home.js'], kind: 'home' });
}

export function demo(t) {
  const d = t.d;
  const body = `<main id="content" class="desk">
  <div class="bar">
    <h1>${d.h}</h1>
    <label class="button"><input id="file" type="file" accept="application/pdf,.pdf"><span data-choose>${d.open}</span></label>
    <p id="message" role="status">${d.hint}<span class="mouse"> ${d.mouse}</span></p>
    <a class="link" id="to-code" href="${REPO}">${d.code}</a>
  </div>
  <div id="viewer"><noscript><p>${d.noscript}</p></noscript></div>
  <div class="drop" hidden><p>${d.drop}</p></div>
</main>
<script type="application/json" id="strings">${JSON.stringify({ ...d, prev: t.prev, next: t.next, pair: t.pair, single: t.single }).replaceAll('<', '\\u003c')}</script>`;
  return page({ t, path: t.demo, alternate: t.lang === 'en' ? '/es/demo/' : '/demo/', title: d.title, description: d.description, body, scripts: ['/demo.js'], kind: 'demo', here: 'demo', footer: false });
}
