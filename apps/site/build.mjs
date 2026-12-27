// Writes the whole site to dist/. Needs the packages already built. Usage: node build.mjs
import { cpSync, existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createCssVariablesTheme, createHighlighter } from 'shiki';
import { docs, llms, PAGES } from './src/docs.mjs';
import { demo, home } from './src/home.mjs';
import { lost, SITE } from './src/layout.mjs';
import { text } from './src/text.mjs';

const here = (p) => fileURLToPath(new URL(p, import.meta.url));
const root = here('../../');
const out = here('dist/');
const pieces = [['web/dist/foliflip.min.js'], ['web/dist/hotspots.min.js'], ['web/dist/zoom.min.js'], ['web/dist/style.css'], ['pdf/dist-test/pdf.min.js']].map(([f]) => join(root, 'packages', f));
for (const f of pieces) if (!existsSync(f)) throw new Error(`Missing ${f}: run pnpm build first`);

const LANGS = ['ts', 'tsx', 'jsx', 'js', 'json', 'html', 'sh', 'yaml', 'dart', 'vue', 'svelte', 'php'];
const shiki = await createHighlighter({ themes: [createCssVariablesTheme({ name: 'paper', variablePrefix: '--c-' })], langs: LANGS });
const highlight = (lang, code) => shiki.codeToHtml(code, { lang: LANGS.includes(lang) ? lang : 'text', theme: 'paper' });

rmSync(out, { recursive: true, force: true });
cpSync(here('public'), out, { recursive: true });
const write = (path, data) => {
  const file = join(out, path.endsWith('/') ? `${path}index.html` : path);
  mkdirSync(dirname(file), { recursive: true });
  writeFileSync(file, data);
};
mkdirSync(join(out, 'lib'));
for (const f of pieces) cpSync(f, join(out, 'lib', f.split(/[\\/]/).at(-1)));
const pdfjs = here('node_modules/pdfjs-dist/');
for (const f of ['pdf', 'pdf.worker', 'pdf.renderer']) cpSync(`${pdfjs}legacy/build/${f}.min.mjs`, join(out, `pdfjs/${f}.min.mjs`));
for (const d of ['wasm', 'cmaps', 'standard_fonts', 'iccs']) cpSync(pdfjs + d, join(out, 'pdfjs', d), { recursive: true, dereference: true });
cpSync(`${pdfjs}LICENSE`, join(out, 'pdfjs/LICENSE'));

for (const t of Object.values(text)) {
  write(t.home, home(t, highlight));
  write(t.demo, demo(t));
}
for (const d of docs(root, highlight)) {
  write(d.path, d.html);
  write(d.raw, d.markdown);
}
write('404.html', lost());
write('docs/llms.txt', llms());
write('robots.txt', `User-agent: *\nAllow: /\n\nSitemap: ${SITE}/sitemap.xml\n`);
const all = ['/', '/es/', '/demo/', '/es/demo/', ...PAGES.map((p) => p.path)];
write('sitemap.xml', `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${all.map((p) => `<url><loc>${SITE}${p}</loc></url>`).join('\n')}\n</urlset>\n`);

// Every link inside the site must go to a file and a heading that exist.
let bad = 0;
for (const p of [...all, '404.html']) {
  const html = readFileSync(join(out, p.endsWith('/') ? `${p}index.html` : p), 'utf8');
  for (const [, href] of html.matchAll(/(?:href|src)="((?:\/|#)[^"]*)"/g)) {
    const [path, hash] = href.split('#');
    const file = join(out, !path ? (p.endsWith('/') ? `${p}index.html` : p) : path.endsWith('/') ? `${path}index.html` : path);
    if (!existsSync(file) || (hash && !readFileSync(file, 'utf8').includes(`id="${hash}"`))) (bad++, console.error(`${p}: broken link ${href}`));
  }
}
console.log(`${all.length} pages in dist/${bad ? `, ${bad} broken links` : ''}`);
process.exit(bad ? 1 : 0);
