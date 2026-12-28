import { defineConfig } from 'tsdown';

const common = { format: 'esm', platform: 'neutral', target: 'es2022', fixedExtension: false } as const;
// They stay as they are: React Native generates native code from them, and finds them by their name.
const specs = /\/spec\//;

export default defineConfig([
  { ...common, entry: ['src/index.tsx'], dts: true, deps: { neverBundle: [specs] } },
  // Only used to check the size budget.
  { ...common, entry: { 'react-native-pdf.min': 'src/index.tsx' }, outDir: 'dist-test', dts: false, minify: true, deps: { neverBundle: [specs] } },
]);
