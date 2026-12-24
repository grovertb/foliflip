import { defineConfig } from 'tsdown';

export default defineConfig([
  { entry: ['src/index.ts'], format: 'esm', dts: true, platform: 'browser', target: 'es2022', fixedExtension: false },
  // For the size budget and the browser tests.
  { entry: { 'pdf.min': 'src/index.ts' }, outDir: 'dist-test', format: 'esm', dts: false, minify: true, platform: 'browser', target: 'es2022', fixedExtension: false },
]);
