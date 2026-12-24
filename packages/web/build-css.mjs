// Copies the stylesheet next to the build, plus the empty types TypeScript 6 asks for.
import { readFileSync, writeFileSync } from 'node:fs';
const css = readFileSync(new URL('src/style.css', import.meta.url), 'utf8');
const min = css.replace(/\/\*[\s\S]*?\*\//g, '').replace(/\s+/g, ' ').replace(/ ?([{};,]) ?/g, '$1').replace(/: /g, ':').replace(/;}/g, '}').trim();
writeFileSync(new URL('dist/style.css', import.meta.url), min);
writeFileSync(new URL('dist/style.css.d.ts', import.meta.url), 'export {};\n');
