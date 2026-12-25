import { fileURLToPath } from 'node:url';
import { defineConfig } from 'vitest/config';

const file = (path: string) => fileURLToPath(new URL(path, import.meta.url));
const native = file('test/native.tsx');

export default defineConfig({
  test: {
    alias: [
      // The sources, so the tests need no build.
      { find: '@foliflip/fold/book', replacement: file('../fold/src/book.ts') },
      { find: '@foliflip/fold', replacement: file('../fold/src/index.ts') },
      // There is no phone here.
      { find: /^react-native(-gesture-handler|-reanimated|-worklets)?$/, replacement: native },
    ],
  },
});
