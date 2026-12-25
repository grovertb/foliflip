import { REPO, text } from './text.mjs';

export const SITE = process.env.SITE_URL ?? 'https://foliflip.com';
export const esc = (s) => s.replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);

const heart = '<svg viewBox="0 0 24 24" role="img" aria-label="LOVE"><path d="M12 20.5s-7.5-4.6-9.3-9.6C1.5 7.4 3.7 4 7.2 4c2 0 3.6 1.1 4.8 2.8C13.2 5.1 14.8 4 16.8 4c3.5 0 5.7 3.4 4.5 6.9-1.8 5-9.3 9.6-9.3 9.6Z"/></svg>';

/** A whole page. `alternate` is the same page in the other language, if there is one. */
export function page({ t, path, alternate, title, description, body, scripts = [], kind, here, footer = true, index = true }) {
  const en = t.lang === 'en' ? path : alternate;
  const links = alternate
    ? `<link rel="alternate" hreflang="${t.lang}" href="${SITE}${path}"><link rel="alternate" hreflang="${t.other.lang}" href="${SITE}${alternate}"><link rel="alternate" hreflang="x-default" href="${SITE}${en}">`
    : '';
  const nav = [['docs', t.docs, t.navDocs], ['demo', t.demo, t.navDemo]].map(([id, href, label]) => `<a href="${href}"${here === id ? ' aria-current="page"' : ''}>${label}</a>`).join('');
  return `<!doctype html>
<html lang="${t.lang}">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover">
<title>${esc(title)}</title>
<meta name="description" content="${esc(description)}">
${index ? `<link rel="canonical" href="${SITE}${path}">${links}` : '<meta name="robots" content="noindex">'}
<meta property="og:type" content="website"><meta property="og:site_name" content="FoliFlip"><meta property="og:title" content="${esc(title)}"><meta property="og:description" content="${esc(description)}"><meta property="og:url" content="${SITE}${path}"><meta property="og:image" content="${SITE}/social.png"><meta property="og:image:width" content="1280"><meta property="og:image:height" content="640"><meta name="twitter:card" content="summary_large_image">
<meta name="theme-color" content="#2a1030">
<meta name="author" content="BLANNI · blanni.com"><link rel="author" href="/humans.txt">
<link rel="icon" href="/icon.svg" type="image/svg+xml">
<link rel="preload" href="/fonts/familjen-grotesk-latin.woff2" as="font" type="font/woff2" crossorigin>
<link rel="stylesheet" href="/lib/style.css"><link rel="stylesheet" href="/site.css">
${scripts.map((s) => `<script type="module" src="${s}"></script>`).join('')}
</head>
<body class="${kind}">
<a class="skip" href="#content">${t.skip}</a>
<header class="top">
  <a class="name" href="${t.home}"><svg viewBox="0 0 32 32" aria-hidden="true"><path class="a" d="M4 3h24v13L16 29H4z"/><path class="b" d="M28 16 16 29V19a3 3 0 0 1 3-3z"/></svg>FoliFlip</a>
  <nav aria-label="${t.nav}">${nav}<a href="${REPO}">${t.navCode}</a>${!alternate && here === 'docs' ? '<a href="/docs/es/empezar/" hreflang="es" lang="es">Español</a>' : ''}${alternate ? `<a class="tongue" href="${alternate}" hreflang="${t.other.lang}" lang="${t.other.lang}">${t.other.label}</a>` : ''}</nav>
</header>
${body}
${footer ? `<footer class="foot">
  <p>${t.foot.mit} <a href="https://github.com/grovertb">Grover Trujillo Benites</a> ${t.foot.others} ${t.foot.thanks}</p>
  <a class="credit" href="https://blanni.com/?utm_source=foliflip&amp;utm_medium=referral&amp;utm_campaign=credito-web" target="_blank" rel="nofollow noopener"><span>${t.credit[0]}</span>${heart.replace('LOVE', t.credit[2])}<span>${t.credit[1]}</span><strong>BLANNI</strong></a>
</footer>` : ''}
</body>
</html>
`;
}

export const lost = () => {
  const t = text.en;
  return page({ t, path: '/404.html', title: t.lost.title, description: t.lost.p, kind: 'lost', index: false, body: `<main id="content" class="sheet canary"><h1>${t.lost.h}</h1><p>${t.lost.p}</p><p lang="es">${text.es.lost.h}. ${text.es.lost.p}</p><p class="actions"><a class="button" href="/">${t.lost.home}</a><a class="link" href="/es/" lang="es">${text.es.lost.home}</a></p></main>` });
};
