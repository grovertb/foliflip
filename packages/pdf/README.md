# @foliflip/pdf

Opens a PDF in [FoliFlip](https://github.com/grovertb/foliflip/blob/main/README.md), in the browser. The file is not uploaded.

```sh
npm install foliflip @foliflip/pdf pdfjs-dist
```

[PDF.js](https://mozilla.github.io/pdf.js/) does the reading. It is loaded only when a file is opened, about 600 kB compressed with gzip.

## Files to copy

Copy these from `node_modules/pdfjs-dist` to a public folder, such as `/pdfjs/`. They must be of the same version you install, so copy them again when you update it.

- `legacy/build/pdf.worker.min.mjs` and `legacy/build/pdf.renderer.min.mjs`
- the folders `wasm`, `cmaps`, `standard_fonts` and `iccs`, about 3.4 MB. The browser only downloads what each PDF needs.

Without `wasm`, JPEG 2000 photos are blank and there is no error.

## Use

```ts
import { createFlipBook } from 'foliflip';
import { zoom } from 'foliflip/zoom';
import { openPdf } from '@foliflip/pdf';
import 'foliflip/style.css';

export async function show(element: HTMLElement, file: Blob | string) {
  const pdf = await openPdf(file, {
    workerSrc: '/pdfjs/pdf.worker.min.mjs',
    rendererSrc: '/pdfjs/pdf.renderer.min.mjs',
    assetsUrl: '/pdfjs/',
  });
  const viewer = createFlipBook(element, { ...pdf.source, plugins: [zoom()] });

  // Call it when another file takes its place.
  return () => {
    viewer.destroy();
    return pdf.close();
  };
}
```

`file` is a `Blob`, such as the one of an `<input type="file">`, or an address.

| Option | |
|---|---|
| `rendererSrc` | Draws the pages in a worker, so the sheet stays smooth. Without it they are drawn on the main thread. |
| `password` | When it is missing or wrong, `openPdf` fails with an error named `PasswordException`. |
| `signal` | Stops opening. Use it when a second file is chosen before the first one is ready. |
| `onProgress` | Bytes read and total. |
| `pdfjs` | The PDF.js module, for pages without a bundler. |

Each page is drawn at the width of the screen, up to 2.4 pixels per point, and kept as an image. With the zoom plugin, only the enlarged page is drawn larger, at 2160 pixels or more.

The sheet has the proportions of the first page. Pages with others are centered in it. Links and text of the PDF cannot be used yet.

## Browsers

Chrome 125, Safari 18 and Firefox 126, or later. In older ones `openPdf` fails with a message that says so.

The words of each page are there for screen readers, unseen. A scanned PDF has none: say what it shows somewhere else.
