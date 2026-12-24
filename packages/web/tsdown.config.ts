import { defineConfig } from 'tsdown';

export default defineConfig([
  { entry: ['src/index.ts', 'src/hotspots.ts', 'src/zoom.ts'], format: 'esm', dts: true, platform: 'browser', target: 'es2022', fixedExtension: false },
  // Single file for CDNs, with the geometry included.
  { entry: { 'foliflip.min': 'src/index.ts' }, format: 'esm', dts: false, minify: true, clean: false, platform: 'browser', target: 'es2022', fixedExtension: false, deps: { alwaysBundle: [/^@foliflip\//] } },
  // Only used to check the size budget.
  { entry: { 'hotspots.min': 'src/hotspots.ts', 'zoom.min': 'src/zoom.ts' }, format: 'esm', dts: false, minify: true, clean: false, platform: 'browser', target: 'es2022', fixedExtension: false },
]);
