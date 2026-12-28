// Packs every package as npm would get it, checks it, and uses it in an empty project. Needs a build first.
import { execFileSync } from 'node:child_process';
import { globSync, mkdtempSync, mkdirSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('..', import.meta.url));
const work = mkdtempSync(join(tmpdir(), 'foliflip-'));
const app = join(work, 'app');
const packed = join(work, 'packed');
let bad = 0;
const fail = (text) => (bad++, console.error(`✗ ${text}`));
const run = (command, cwd) => {
  try {
    return execFileSync(command, { cwd, encoding: 'utf8', shell: true, stdio: ['ignore', 'pipe', 'pipe'] });
  } catch (error) {
    fail(`${command}\n${error.stdout}${error.stderr}`);
    return '';
  }
};
// The version of package.json, also when pnpm is not installed.
const pnpm = process.env.npm_config_user_agent?.startsWith('pnpm') ? 'pnpm' : `npx -y ${JSON.parse(readFileSync(join(root, 'package.json'), 'utf8')).packageManager}`;

try {
  mkdirSync(app);
  run(`${pnpm} --filter "./packages/*" --filter "!@foliflip/fold" pack --pack-destination "${packed}"`, root);
  const files = {};
  for (const file of readdirSync(packed)) {
    const path = join(packed, file);
    const dir = join(work, file.replace('.tgz', ''));
    mkdirSync(dir);
    // Relative paths: GNU tar takes the "C:" of Windows for a server.
    run(`tar -xzf "../packed/${file}"`, dir);
    const manifest = readFileSync(join(dir, 'package/package.json'), 'utf8');
    const { name, ...fields } = JSON.parse(manifest);
    files[name] = path;
    for (const field of ['homepage', 'bugs', 'repository', 'license']) if (!fields[field]) fail(`${name} has no "${field}"`);
    if (manifest.includes('"workspace:')) fail(`${name} has "workspace:" and could not be installed`);
    // It goes inside the ones that use it.
    if (fields.dependencies?.['@foliflip/fold']) fail(`${name} needs @foliflip/fold, that is not published`);
    for (const it of globSync('package/dist/**/*.{js,ts}', { cwd: dir })) if (/(from|import\()\s*["']@foliflip\/fold/.test(readFileSync(join(dir, it), 'utf8'))) fail(`${name}: ${it} asks for @foliflip/fold, that is not published`);
    for (const needed of ['LICENSE', 'README.md', 'dist']) if (!readdirSync(join(dir, 'package')).includes(needed)) fail(`${name} has no ${needed}`);
    run(`npx publint "${join(dir, 'package')}" --strict`, root);
    // Only modules, on purpose: require() of ESM works since Node 20.19.
    run(`npx attw "${path}" --profile esm-only --no-emoji --format ascii`, root);
    console.log(`✓ ${name}, ${(readFileSync(path).length / 1024).toFixed(1)} kB`);
  }

  // Every function of the geometry must be able to run on the UI thread of Reanimated.
  for (const code of readFileSync(join(root, 'packages/fold/dist/index.js'), 'utf8').split(/^function /m).slice(1))
    if (!/^\w+\([^)]*\) \{\s*"worklet";/.test(code)) fail(`@foliflip/fold: ${/^\w+/.exec(code)[0]} is not a worklet`);

  for (const [name, it] of Object.entries(await import(new URL('../packages/fold/dist/index.js', import.meta.url))))
    if (typeof it === 'function' && !/\{\s*["']worklet["'];/.test(String(it))) fail(`@foliflip/fold: ${name} is not a worklet`);
  // The turn too: what loses its mark in the build would crash the app.
  const marks = (files) => files.reduce((sum, file) => sum + (readFileSync(join(root, 'packages', file), 'utf8').match(/^\s*["']worklet["'];/gm)?.length ?? 0), 0);
  if (marks([...readdirSync(join(root, 'packages/react-native/src')).map((file) => `react-native/src/${file}`), 'fold/dist/index.js']) !== marks(['react-native/dist/index.js'])) fail('@foliflip/react-native: some worklets lost their mark');
  // Its native code goes in the package, without what a build leaves next to it.
  const pdf = globSync('foliflip-react-native-pdf-*/package/**/*.*', { cwd: work }).map((it) => it.replaceAll('\\', '/').split('/package/')[1]);
  for (const needed of ['FoliflipPdf.podspec', 'android/build.gradle', 'android/src/main/java/com/foliflip/pdf/FoliflipPdfPackage.kt', 'ios/FoliflipPdf.mm', 'spec/NativeFoliflipPdf.ts', 'spec/FoliflipPdfPageNativeComponent.ts']) if (!pdf.includes(needed)) fail(`@foliflip/react-native-pdf has no ${needed}`);
  if (pdf.some((it) => it.startsWith('android/build/'))) fail('@foliflip/react-native-pdf has the build of Android');
  // Next.js needs it to use the component from the server.
  if (!/^['"]use client['"]/.test(readFileSync(join(root, 'packages/react/dist/index.js'), 'utf8'))) fail('@foliflip/react lost "use client"');

  const overrides = Object.fromEntries(Object.entries(files).map(([name, path]) => [name, `file:${path.replaceAll('\\', '/')}`]));
  const version = (name) => JSON.parse(readFileSync(join(root, 'node_modules', name, 'package.json'), 'utf8')).version;
  writeFileSync(join(app, 'package.json'), JSON.stringify({ private: true, type: 'module', dependencies: { ...overrides, react: '^19.0.0', 'react-dom': '^19.0.0', 'pdfjs-dist': '^6.5.0' }, devDependencies: { typescript: version('typescript'), '@types/react': '^19.0.0' } }));
  writeFileSync(join(app, 'pnpm-workspace.yaml'), `packages: []\noverrides:\n${Object.entries(overrides).map(([name, path]) => `  '${name}': '${path}'\n`).join('')}`);
  run(`${pnpm} install --prefer-offline --ignore-scripts`, app);
  writeFileSync(
    join(app, 'page.tsx'),
    `import { createFlipBook, parseBook, type Book } from 'foliflip';
import { hotspots } from 'foliflip/hotspots';
import { zoom } from 'foliflip/zoom';
import 'foliflip/style.css';
import { openPdf, PdfError } from '@foliflip/pdf';
import { BookError, FlipBook, parseBook as parse, type FlipBookController } from '@foliflip/react';

export const book: Book = parseBook({});
export const viewer = createFlipBook(document.body, { book, plugins: [zoom(), hotspots()] });
export const pdf = openPdf('a.pdf', { workerSrc: '', assetsUrl: '' });
export const reason = (e: unknown) => (e instanceof PdfError ? e.reason : e instanceof BookError ? e.path : '');
export const seen = (c: FlipBookController) => [c.visiblePages, parse({}).format === 1];
// @ts-expect-error it needs a book, or pageCount and renderPage
createFlipBook(document.body, { pageCount: 2 });
// @ts-expect-error they are only read at the start
viewer.update({ plugins: [] });
export const page = <FlipBook book={book} />;
export const linked = <FlipBook pageCount={2} renderPage={(i, { goTo }) => <button onClick={() => goTo(1)}>{i}</button>} />;
`,
  );
  for (const resolution of ['bundler', 'nodenext'])
    run(`npx tsc --noEmit --strict --jsx react-jsx --target es2022 --lib es2022,dom,dom.iterable --module ${resolution === 'bundler' ? 'esnext' : 'nodenext'} --moduleResolution ${resolution} page.tsx`, app);
  writeFileSync(
    join(app, 'native.tsx'),
    `import { FlipBook, parseBook, type FlipBookController } from '@foliflip/react-native';
import { openPdf, PdfError } from '@foliflip/react-native-pdf';
import { createRef } from 'react';

const viewer = createRef<FlipBookController>();
export const screen = <FlipBook ref={viewer} book={parseBook({})} style={{ flex: 1 }} onHotspotTap={({ href }) => href} />;
export const go = () => viewer.current?.goTo(2, { animate: false });
export const pdf = async () => <FlipBook {...(await openPdf('/a.pdf', { onLinkTap: ({ href }) => href })).source} />;
export const reason = (e: unknown) => (e instanceof PdfError ? e.reason : '');
`,
  );
  run('npx tsc --noEmit --strict --skipLibCheck --jsx react-jsx --target es2022 --lib es2022 --module esnext --moduleResolution bundler native.tsx', app);
  // A server imports them without a browser.
  writeFileSync(
    join(app, 'server.mjs'),
    `import { createElement } from 'react';
import { renderToString } from 'react-dom/server';
import { FlipBook } from '@foliflip/react';
await Promise.all(['foliflip', 'foliflip/zoom', 'foliflip/hotspots', '@foliflip/pdf'].map((it) => import(it)));
const html = renderToString(createElement(FlipBook, { pageCount: 2, renderPage: (i) => 'Page number ' + i }));
if (!html.includes('Page number 1')) throw new Error('the server sent no pages: ' + html);
`,
  );
  run('node server.mjs', app);
  if (!bad) console.log('✓ installed, compiled and rendered in an empty project');
} finally {
  rmSync(work, { recursive: true, force: true, maxRetries: 3 });
}
process.exit(bad ? 1 : 0);
