import { defineConfig } from 'tsdown';

export default defineConfig([
  { entry: ['src/index.ts', 'src/book.ts'], format: 'esm', dts: true, platform: 'neutral', target: 'es2022', fixedExtension: false },
  // Only used to check the size budget.
  { entry: { 'fold.min': 'src/index.ts' }, format: 'esm', dts: false, minify: true, clean: false, platform: 'neutral', target: 'es2022', fixedExtension: false },
]);
