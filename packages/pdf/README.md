# @foliflip/pdf

Opens a PDF in [FoliFlip](https://github.com/grovertb/foliflip/blob/main/README.md), in the browser. The file is not uploaded. For phone apps, see the guides of [React Native](https://github.com/grovertb/foliflip/blob/main/docs/react-native.md) and [Flutter](https://github.com/grovertb/foliflip/blob/main/docs/flutter.md).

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
| `linkTarget` | `'_blank'` opens web links in another tab. Default: `'_self'`, the same one. |
| `onLinkTap` | Is called with `href`, `pageIndex` and `preventDefault()` before a link leaves the book. |
| `password` | For the files that need one. |
| `signal` | Stops opening. Use it when a second file is chosen before the first one is ready. |
| `onProgress` | Bytes read and total. The total is `0` when the server does not say it. If it sends the file compressed, the total begins with the compressed size, and is `0` once more than that has come. |
| `timeout` | Milliseconds without receiving anything of the file before it gives up, also with a page of an open file. A slow page that keeps arriving is not given up. `0` or `Infinity` waits forever. Default: `30000`. |
| `pdfjs` | The PDF.js module, for pages without a bundler. |

Each page is drawn at the width of the screen, up to 2.4 pixels per point, and kept as an image. With the zoom plugin, only the enlarged page is drawn larger, at 2160 pixels or more.

The sheet has the proportions of the first page. Pages with others are centered in it. The text of the PDF cannot be selected or copied yet.

## When a file does not open

`openPdf` fails with a `PdfError`. Its `reason` is for your own message:

| `reason` | |
|---|---|
| `password-needed` | It has a password. Ask for it and open the file again. |
| `password-wrong` | It is not that one. |
| `invalid-file` | It is not a PDF, it is cut or damaged, or it has no pages. |
| `server` | The server did not give it: `status` has the code, such as 404. |
| `connection` | It could not be made, it was lost, or nothing arrived in the time of `timeout`. |
| `old-browser` | PDF.js does not work in it. |
| `unknown` | Anything else. Look first at `workerSrc`. |

`cause` has the error of PDF.js, to investigate. Its names and texts change with its versions.

```ts
import { openPdf, PdfError, type OpenPdfOptions, type PdfFile } from '@foliflip/pdf';

export async function openOrAsk(file: Blob, options: OpenPdfOptions): Promise<PdfFile | undefined> {
  try {
    return await openPdf(file, options);
  } catch (error) {
    if (!(error instanceof PdfError)) throw error;
    if (!error.reason.startsWith('password')) {
      alert('That file could not be opened.');
      return;
    }
    const password = prompt(error.reason === 'password-wrong' ? 'Try another password' : 'Password');
    return password ? openOrAsk(file, { ...options, password }) : undefined;
  }
}
```

If you stop it with `signal`, it fails with the reason of the signal, as `fetch` does: an `AbortError`, that is not a `PdfError`.

A file that lost a page opens with the ones before it. The lost one is the last, it only has its number and a button to try again, and `onError` of the viewer is called with its `pageIndex`.

## When the connection is lost later

The browser asks for a large file in pieces, as the pages need them. If the piece of a page does not arrive, `onError` gets a `PdfError` with the reason `connection`, and the page has a [button to try again](https://github.com/grovertb/foliflip/blob/main/docs/options.md#pages-that-fail). To try again opens the file again from its address, inside, and keeps the page: the address must still work. It also happens by itself when the connection comes back. A `Blob` is whole from the start.

## Links

The links of the file work, also with the keyboard, with zoom and for screen readers. There is nothing to add: `hotspots()` is not needed. To count them or to stop one, use `onLinkTap`: `onHotspotTap` is only for books.

- The ones to a page of the same file, as in an index, turn to it.
- `http` and `https` open in the same tab, as any link. With `linkTarget: '_blank'` they open in another one, that cannot reach yours. Use it when people choose a file from their device: if they leave the page, they have to choose it again.
- `mailto` and `tel` open their app. Any other address is left out.
- Buttons made with JavaScript, attached files and actions such as "next page" are left out too.

The name of a link is its description in the file, or the words under it. Without them, it is the address, or `#5` for page 5: ask whoever makes the PDF for descriptions where a picture is a link.

If you call `source.renderPage` from your own function, pass on the third argument whole: the links use its `goTo`.

## Browsers

Chrome 126, Safari 18 and Firefox 126, or later. In older ones `openPdf` fails with the reason `old-browser`.

The words of each page are there for screen readers, unseen. A scanned PDF has none: say what it shows somewhere else.
