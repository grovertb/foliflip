// Bundles the React test page from the sources, for the browser and for Node.
import { fileURLToPath } from 'node:url';
import { build } from 'tsdown';

const here = fileURLToPath(new URL('.', import.meta.url));
const common = {
  cwd: here, config: false, dts: false, format: 'esm', target: 'es2022', logLevel: 'warn', clean: false, fixedExtension: false,
  tsconfig: fileURLToPath(new URL('../../../tsconfig.json', import.meta.url)), outDir: '../dist-test', deps: { alwaysBundle: [/./], onlyBundle: false },
};
await Promise.all([
  build({ ...common, entry: ['client.tsx'], platform: 'browser', define: { 'process.env.NODE_ENV': '"development"' } }),
  build({ ...common, entry: ['server.tsx'], platform: 'node' }),
  // Only used to check the size budget.
  build({ ...common, entry: { 'react.min': '../src/index.tsx' }, platform: 'neutral', minify: true, deps: { neverBundle: [/^(react|react-dom|foliflip)(\/|$)/] } }),
]);
