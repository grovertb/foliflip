import { defineConfig } from 'tsdown';

// The geometry and the check of a book go inside: @foliflip/fold is not published.
const deps = { alwaysBundle: [/^@foliflip\/fold/] };

export default defineConfig([
  { entry: ['src/index.ts', 'src/hotspots.ts', 'src/zoom.ts'], format: 'esm', dts: true, platform: 'browser', target: 'es2022', fixedExtension: false, deps },
  // Single file for CDNs.
  { entry: { 'foliflip.min': 'src/index.ts' }, format: 'esm', dts: false, minify: true, clean: false, platform: 'browser', target: 'es2022', fixedExtension: false, deps },
  // Only used to check the size budget.
  { entry: { 'hotspots.min': 'src/hotspots.ts', 'zoom.min': 'src/zoom.ts' }, format: 'esm', dts: false, minify: true, clean: false, platform: 'browser', target: 'es2022', fixedExtension: false },
]);
