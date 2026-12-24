import { defineConfig } from 'tsdown';

export default defineConfig({ entry: ['src/index.tsx'], format: 'esm', dts: true, minify: false, platform: 'neutral', target: 'es2022', fixedExtension: false });
