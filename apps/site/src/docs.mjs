import { readFileSync } from 'node:fs';
import { dirname, join, relative } from 'node:path';
import { Marked, Parser, TextRenderer } from 'marked';
import { esc, page, SITE } from './layout.mjs';
import { REPO, text } from './text.mjs';

/** File in the repository, address, name in the menu, group of the menu and the same page in the other language. */
export const PAGES = [
  ['docs/getting-started.md', '/docs/', 'Getting started', 'start', 'docs/es/empezar.md'],
  ['docs/books.md', '/docs/books/', 'Books of images', 'start'],
  ['docs/options.md', '/docs/options/', 'Options, methods and events', 'start'],
  ['docs/accessibility.md', '/docs/accessibility/', 'Accessibility', 'start'],
  ['docs/recipes.md', '/docs/recipes/', 'Vue, Svelte, Angular and more', 'start', 'docs/es/recetas.md'],
  ['docs/react-native.md', '/docs/react-native/', 'React Native', 'mobile', 'docs/es/react-native.md'],
  ['docs/flutter.md', '/docs/flutter/', 'Flutter', 'mobile', 'docs/es/flutter.md'],
  ['docs/migrate-from-page-flip.md', '/docs/migrate/page-flip/', 'page-flip', 'guides', 'docs/es/migrar-desde-page-flip.md'],
  ['docs/migrate-from-react-pageflip.md', '/docs/migrate/react-pageflip/', 'react-pageflip', 'guides', 'docs/es/migrar-desde-react-pageflip.md'],
  ['packages/web/README.md', '/docs/packages/web/', 'foliflip', 'packages'],
  ['packages/react/README.md', '/docs/packages/react/', '@foliflip/react', 'packages'],
  ['packages/pdf/README.md', '/docs/packages/pdf/', '@foliflip/pdf', 'packages'],
  ['packages/react-native-pdf/README.md', '/docs/packages/react-native-pdf/', '@foliflip/react-native-pdf', 'packages'],
  ['packages/flutter_pdf/README.md', '/docs/packages/flutter-pdf/', 'foliflip_pdf', 'packages'],
  ['packages/fold/README.md', '/docs/packages/fold/', '@foliflip/fold', 'packages'],
  ['docs/es/empezar.md', '/docs/es/empezar/', 'Empezar', 'start', 'docs/getting-started.md'],
  ['docs/es/recetas.md', '/docs/es/recetas/', 'Vue, Svelte, Angular y más', 'start', 'docs/recipes.md'],
  ['docs/es/react-native.md', '/docs/es/react-native/', 'React Native', 'mobile', 'docs/react-native.md'],
  ['docs/es/flutter.md', '/docs/es/flutter/', 'Flutter', 'mobile', 'docs/flutter.md'],
  ['docs/es/migrar-desde-page-flip.md', '/docs/es/migrar-desde-page-flip/', 'page-flip', 'guides', 'docs/migrate-from-page-flip.md'],
  ['docs/es/migrar-desde-react-pageflip.md', '/docs/es/migrar-desde-react-pageflip/', 'react-pageflip', 'guides', 'docs/migrate-from-react-pageflip.md'],
].map(([file, path, name, group, twin]) => ({ file, path, name, group, twin, lang: file.startsWith('docs/es/') ? 'es' : 'en' }));

const byFile = new Map(PAGES.map((p) => [p.file, p]));
/** Text of a heading or a paragraph, without its format. */
const words = (tokens) => Parser.parseInline(tokens, { renderer: new TextRenderer() });
const slug = (s) => s.toLowerCase().replace(/[^\p{L}\p{N} _-]/gu, '').trim().replaceAll(' ', '-');

/** Points a link of the repository to the site, or to GitHub when the site does not have it. */
function follow(href, from) {
  if (/^(https?:|#)/.test(href)) return href;
  const [path, hash] = href.split('#');
  let target = relative('.', join(dirname(from), path)).replaceAll('\\', '/');
  if (target === 'docs/README.md') target = 'docs/getting-started.md';
  const found = byFile.get(target) ?? byFile.get(`${target}/README.md`);
  return (found ? found.path : `${REPO}/blob/main/${target}`) + (hash ? `#${hash}` : '');
}

export function docs(root, highlight) {
  return PAGES.map((it) => {
    const source = readFileSync(join(root, it.file), 'utf8');
    const t = text[it.lang];
    const marked = new Marked({
      renderer: {
        code: ({ text: code, lang }) => highlight(lang || 'text', code),
        heading({ tokens, depth }) {
          const inside = this.parser.parseInline(tokens);
          return depth === 1 ? `<h1>${inside}</h1>` : `<h${depth} id="${slug(words(tokens))}">${inside}</h${depth}>`;
        },
        link({ href, tokens }) {
          return `<a href="${esc(follow(href, it.file))}">${this.parser.parseInline(tokens)}</a>`;
        },
        table(token) {
          const cell = (c, tag) => `<${tag}${c.align ? ` class="${c.align}"` : ''}>${this.parser.parseInline(c.tokens)}</${tag}>`;
          const head = token.header.some((c) => c.text) ? `<thead><tr>${token.header.map((c) => cell(c, c.text ? 'th' : 'td')).join('')}</tr></thead>` : '';
          return `<div class="table" tabindex="0" role="group" aria-label="${it.lang === 'es' ? 'Tabla' : 'Table'}"><table>${head}<tbody>${token.rows.map((r) => `<tr>${r.map((c) => cell(c, 'td')).join('')}</tr>`).join('')}</tbody></table></div>`;
        },
      },
    });
    // The header already has the link to the other language.
    const html = marked.parse(source.replace(/^\[(In English|En español)\]\([^)]+\)\.?[ \n]?/m, ''));
    // Until the first release, the commands of the page do not work yet. Some pages already say it.
    const soon = /npm install/.test(source) && !/not on npm yet|no está en npm/.test(source) ? `${t.code.soon} [${t.code.source}](${REPO}#development).` : '';
    const title = /^# (.+)$/m.exec(source)[1];
    const first = marked.lexer(source).find((k) => k.type === 'paragraph' && !/^\[(In English|En español)\]/.test(k.text));
    const description = (first ? words(first.tokens) : t.description).replace(/\s+/g, ' ').slice(0, 158);
    const groups = ['start', 'mobile', 'guides', 'packages'].map((g) => {
      const own = PAGES.filter((p) => p.group === g && (g === 'packages' || p.lang === it.lang));
      return `<h2>${t.doc[g]}</h2><ul>${own.map((p) => `<li><a href="${p.path}"${p === it ? ' aria-current="page"' : ''}>${p.name}</a></li>`).join('')}</ul>`;
    }).join('');
    const menu = `<nav aria-label="${t.doc.nav}">${groups}</nav>`;
    const raw = `${it.path.replace(/\/$/, '')}.md`;
    const body = `<div class="docs"><details class="menu"><summary>${t.doc.menu}</summary>${menu}</details><aside>${menu}</aside>
<main id="content"><article>${soon ? html.replace('</h1>', `</h1><div class="soon">${marked.parse(soon)}</div>`) : html}</article><p class="edit"><a href="${REPO}/edit/main/${it.file}">${t.doc.edit}</a><a href="${raw}">${t.doc.raw}</a></p></main></div>`;
    const markdown = (soon ? source.replace(/^# .+$/m, (h) => `${h}\n\n${soon}`) : source).replace(/\]\(([^)]+)\)/g, (_, href) => {
      const to = follow(href, it.file);
      return `](${to.startsWith('/') ? SITE + to.replace(/\/(#.*)?$/, '.md$1') : to})`;
    });
    return { ...it, raw, markdown, html: page({ t, path: it.path, alternate: byFile.get(it.twin)?.path, title: `${title} | FoliFlip`, description, body, kind: 'doc', here: 'docs' }) };
  });
}

export const llms = () => `# FoliFlip

> Page-flip viewer for the web and React, with early versions for React Native and Flutter. Pages can be images or live HTML, with links and buttons that work, zoom, PDF files and screen readers. MIT.

On the web, the container needs a height of its own, and \`foliflip/style.css\` must be imported once.

${['start', 'mobile', 'guides', 'packages'].map((g) => `## ${text.en.doc[g]}\n\n${PAGES.filter((p) => p.lang === 'en' && p.group === g).map((p) => `- [${p.name}](${SITE}${p.path.replace(/\/$/, '')}.md)`).join('\n')}`).join('\n\n')}
`;
