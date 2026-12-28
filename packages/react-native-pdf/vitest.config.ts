import { fileURLToPath } from 'node:url';
import { defineConfig } from 'vitest/config';

const file = (path: string) => fileURLToPath(new URL(path, import.meta.url));

export default defineConfig({
  test: {
    alias: [
      // The sources, so the tests need no build.
      { find: '@foliflip/fold/book', replacement: file('../fold/src/book.ts') },
      { find: '@foliflip/fold', replacement: file('../fold/src/index.ts') },
      { find: '@foliflip/react-native', replacement: file('../react-native/src/index.tsx') },
      // There is no phone here.
      { find: /^react-native(-gesture-handler|-reanimated|-worklets)?$/, replacement: file('../react-native/test/native.tsx') },
      { find: /^.*\/spec\/NativeFoliflipPdf\.ts$/, replacement: file('test/phone.ts') },
      { find: /^.*\/spec\/FoliflipPdfPageNativeComponent\.ts$/, replacement: file('test/phone-page.tsx') },
    ],
  },
});
