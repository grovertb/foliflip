import { defineConfig } from 'tsdown';

const common = { format: 'esm', platform: 'neutral', target: 'es2022', fixedExtension: false } as const;

export default defineConfig([
  { ...common, entry: ['src/index.tsx'], dts: true },
  // Only used to check the size budget.
  { ...common, entry: { 'react-native.min': 'src/index.tsx' }, outDir: 'dist-test', dts: false, minify: true },
]);
