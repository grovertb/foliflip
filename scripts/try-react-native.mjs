// Creates an app with the example of React Native and the packages as npm would get them. Needs a build first.
//   node scripts/try-react-native.mjs [version of React Native] [folder that does not exist yet] [--pdf]
// With --pdf, it is the example that opens a PDF.
import { execSync } from 'node:child_process';
import { cpSync, existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { basename, dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const CLI = '@react-native-community/cli@21.1.2';
// The ones that go with each version: https://docs.swmansion.com/react-native-reanimated/docs/guides/compatibility/
const PEERS = {
  '0.80': { 'react-native-reanimated': '4.1.0', 'react-native-worklets': '0.5.0', 'react-native-gesture-handler': '2.28.0' },
  '0.89': { 'react-native-reanimated': '4.9.0', 'react-native-worklets': '0.15.0', 'react-native-gesture-handler': '3.5.2' },
};

const root = fileURLToPath(new URL('..', import.meta.url));
const read = (path) => JSON.parse(readFileSync(path, 'utf8'));
const args = process.argv.slice(2).filter((it) => it !== '--pdf');
const pdf = process.argv.includes('--pdf');
const version = args[0] ?? '0.89.1';
const peers = PEERS[version.split('.', 2).join('.')];
if (!peers) throw new Error(`Add to PEERS the versions that go with React Native ${version}. There are: ${Object.keys(PEERS).join(', ')}`);
const app = args[1] ? resolve(args[1]) : join(mkdtempSync(join(tmpdir(), 'foliflip-')), 'app');
if (existsSync(app)) throw new Error(`${app} already exists`);
const run = (command, cwd) => {
  console.log(`> ${command}`);
  execSync(command, { cwd, stdio: 'inherit' });
};
// The version of package.json, also when pnpm is not installed.
const pnpm = process.env.npm_config_user_agent?.startsWith('pnpm') ? 'pnpm' : `npx -y ${read(join(root, 'package.json')).packageManager}`;

mkdirSync(dirname(app), { recursive: true });
run(`npx -y ${CLI} init FoliFlipExample --version ${version} --package-name com.foliflip.example --directory "${basename(app)}" --pm npm --skip-install --skip-git-init`, dirname(app));

const packed = join(app, 'packed');
const ours = ['fold', 'react-native', ...(pdf ? ['react-native-pdf'] : [])];
run(`${pnpm} ${ours.map((it) => `--filter @foliflip/${it}`).join(' ')} pack --pack-destination "${packed}"`, root);
// The name goes before the version: foliflip-react-native-0.1.0.tgz.
const file = (name) => `file:packed/${readdirSync(packed).find((it) => it.startsWith(`foliflip-${name}-`) && /\d/.test(it[name.length + 10]))}`;
const manifest = read(join(app, 'package.json'));
Object.assign(manifest.dependencies, peers, Object.fromEntries(ours.map((it) => [`@foliflip/${it}`, file(it)])));
writeFileSync(join(app, 'package.json'), JSON.stringify(manifest, null, 2));
writeFileSync(join(app, 'babel.config.js'), "module.exports = {\n  presets: ['module:@react-native/babel-preset'],\n  plugins: ['react-native-worklets/plugin'],\n};\n");
cpSync(join(root, 'examples/react-native', pdf ? 'Pdf.tsx' : 'App.tsx'), join(app, 'App.tsx'));

run('npm install --no-audit --no-fund', app);
run('npx tsc --noEmit', app);
console.log(`\n✓ React Native ${version} in ${app}\n  npx react-native run-android\n  cd ios && bundle install && bundle exec pod install && cd .. && npx react-native run-ios`);
