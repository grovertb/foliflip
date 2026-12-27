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
| `links` | `false` leaves the links of the file out. |
| `password` | When it is missing or wrong, `openPdf` fails with an error named `PasswordException`. |
| `signal` | Stops opening. Use it when a second file is chosen before the first one is ready. |
| `onProgress` | Bytes read and total. |
| `pdfjs` | The PDF.js module, for pages without a bundler. |

Each page is drawn at the width of the screen, up to 2.4 pixels per point, and kept as an image. With the zoom plugin, only the enlarged page is drawn larger, at 2160 pixels or more.

The sheet has the proportions of the first page. Pages with others are centered in it. The text of the PDF cannot be selected or copied yet.

## When a file does not open

`openPdf` fails with an error. Its `name` says why, to show your own message:

| `name` | |
|---|---|
| `PasswordException` | It needs a password, or the one given is wrong: `code` is 1 or 2. |
| `InvalidPDFException` | It is not a PDF, it is cut or damaged, or it has no pages. |
| `ResponseException` | The server did not give it: `status` has the code. |
| `AbortError` | You stopped it with `signal`. |
| `UnknownErrorException` | The connection was lost. |

When the connection is lost halfway, or the server stops answering, there may be no error at all. Give it a time limit with `signal`, that starts again on every `onProgress`:

```ts
import { openPdf, type OpenPdfOptions } from '@foliflip/pdf';

export async function openWithLimit(url: string, options: OpenPdfOptions, seconds = 20) {
  const stop = new AbortController();
  let timer: ReturnType<typeof setTimeout> | undefined;
  const wait = () => {
    clearTimeout(timer);
    timer = setTimeout(() => stop.abort(), seconds * 1000);
  };
  wait();
  try {
    return await openPdf(url, { ...options, signal: stop.signal, onProgress: wait });
  } finally {
    clearTimeout(timer);
  }
}
```

A file that lost a page opens with the ones before it. The lost one is the last, it is empty, and `onError` of the viewer is called with its `pageIndex`.

## Links

The links of the file work, also with the keyboard, with zoom and for screen readers. There is nothing to add: `hotspots()` is not needed, and `onHotspotTap` is not called for them.

- The ones to a page of the same file, as in an index, turn to it.
- `http` and `https` open in another tab, that cannot reach yours. `mailto` and `tel` open their app. Any other address is left out.
- Buttons made with JavaScript, attached files and actions such as "next page" are left out too.

The name of a link is its description in the file, or the words under it. Without them, it is the address, or `#5` for page 5: ask whoever makes the PDF for descriptions where a picture is a link.

If you call `source.renderPage` from your own function, pass on the third argument whole: the links use its `goTo`.

## Browsers

Chrome 125, Safari 18 and Firefox 126, or later. In older ones `openPdf` fails with a message that says so.

The words of each page are there for screen readers, unseen. A scanned PDF has none: say what it shows somewhere else.
