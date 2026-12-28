import { defineConfig } from 'tsdown';

// The geometry and the check of a book go inside: @foliflip/fold is not published.
const common = { format: 'esm', platform: 'neutral', target: 'es2022', fixedExtension: false, deps: { alwaysBundle: [/^@foliflip\/fold/] } } as const;

export default defineConfig([
  { ...common, entry: ['src/index.tsx'], dts: true },
  // Only used to check the size budget.
  { ...common, entry: { 'react-native.min': 'src/index.tsx' }, outDir: 'dist-test', dts: false, minify: true },
]);
