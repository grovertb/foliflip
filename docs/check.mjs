// Compiles the ts and tsx examples of the documentation, and checks its links. Usage: node docs/check.mjs
import { execFileSync } from 'node:child_process';
import { existsSync, globSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('..', import.meta.url));
const out = join(root, 'dist-test');
const files = ['README.md', 'README.es.md', 'CONTRIBUTING.md', 'SECURITY.md', 'docs/llms.txt', ...globSync('{docs,docs/es,packages/*,skills/*}/*.md', { cwd: root })];
rmSync(out, { recursive: true, force: true });
mkdirSync(out);
let bad = 0;
let examples = 0;
// Not installed here: those recipes are tried in a project of their own.
const apart = /from '(@angular\/|react-native-webview')/;
const anchor = (title) => title.toLowerCase().replace(/[^\p{L}\p{N} _-]/gu, '').replaceAll(' ', '-');
for (const file of files) {
  const text = readFileSync(join(root, file), 'utf8');
  const lines = text.split('\n');
  for (let i = 0; i < lines.length; i++) {
    const kind = /^```(tsx?)\s*$/.exec(lines[i])?.[1];
    if (!kind) continue;
    const end = lines.findIndex((line, k) => k > i && /^```\s*$/.test(line));
    if (end < 0) {
      bad++;
      console.error(`${file}:${i + 1}: code block without an end`);
      break;
    }
    // Without an import it is a fragment, that cannot be compiled alone.
    const code = lines.slice(i + 1, end).join('\n');
    if (/^import /m.test(code) && !apart.test(code)) {
      examples++;
      writeFileSync(join(out, `${file.replace(/\W+/g, '_')}_${i + 2}.${kind}`), `${code}\nexport {};\n`);
    }
    i = end;
  }
  for (const [, link] of text.replace(/```[\s\S]*?```/g, '').matchAll(/\]\(([^)]+)\)/g)) {
    if (/^https?:/.test(link)) continue;
    const [path, hash] = link.split('#');
    const target = path ? resolve(root, dirname(file), path) : join(root, file);
    const found = existsSync(target) && (!hash || [...readFileSync(target, 'utf8').matchAll(/^#+ (.+)$/gm)].some(([, t]) => anchor(t.trim()) === hash));
    if (!found) (bad++, console.error(`${file}: broken link ${link}`));
  }
}
writeFileSync(join(out, 'css.d.ts'), "declare module '*.css';\n");
const base = JSON.parse(readFileSync(join(root, 'tsconfig.json'), 'utf8'));
const paths = Object.fromEntries(Object.entries(base.compilerOptions.paths).map(([k, [v]]) => [k, [`.${v}`]]));
for (const it of ['react-native-gesture-handler', 'react-native-reanimated', 'react-native-worklets']) paths[it] = [`../packages/react-native/node_modules/${it}`];
// A path does not read "exports", where React Native says which are its types.
paths['react-native'] = ['../packages/react-native/node_modules/react-native/types_generated/index.d.ts'];
for (const it of ['react', 'react/jsx-runtime']) paths[it] = [`../packages/react/node_modules/@types/${it}`];
writeFileSync(join(out, 'tsconfig.json'), JSON.stringify({ extends: '../tsconfig.json', compilerOptions: { paths, noUnusedLocals: false }, include: ['.'] }));
try {
  execFileSync(process.execPath, [join(root, 'node_modules/typescript/bin/tsc'), '-p', out], { stdio: 'inherit' });
} catch {
  bad++;
}
console.log(`${files.length} pages, ${examples} examples${bad ? ', with mistakes' : ', all good'}`);
process.exit(bad ? 1 : 0);
