# @foliflip/react-native-pdf

Opens a PDF in [@foliflip/react-native](https://github.com/grovertb/foliflip/blob/main/packages/react-native/README.md), with the reader of the phone: `PdfRenderer` on Android and PDFKit on iPhone. There is nothing else to download, and the file is not uploaded.

> Early version, not on npm yet. Tried on a phone with Android 13 and on emulators with Android 12 and 16. **The iPhone part is written, but it has never been compiled or tried.**

React Native 0.80 or later, with the new architecture, and `compileSdkVersion` 35 or later, that its template already has.

```sh
npm install @foliflip/react-native @foliflip/react-native-pdf
```

It has native code: build the app again after installing it. In Expo it needs a development build.

```tsx
import { FlipBook } from '@foliflip/react-native';
import { openPdf, type PdfFile } from '@foliflip/react-native-pdf';
import { useEffect, useState } from 'react';
import { Linking } from 'react-native';

export function Catalogue({ address }: { address: string }) {
  const [pdf, setPdf] = useState<PdfFile>();

  useEffect(() => {
    const control = new AbortController();
    let file: PdfFile | undefined;
    openPdf(address, { signal: control.signal, onLinkTap: ({ href }) => void Linking.openURL(href) })
      .then((it) => setPdf((file = it)))
      .catch((error) => control.signal.aborted || console.error(error));
    return () => {
      control.abort();
      void file?.close();
      setPdf(undefined);
    };
  }, [address]);

  return pdf && <FlipBook style={{ flex: 1 }} {...pdf.source} />;
}
```

The file is a text with one of these:

- A path, or a `file://` address.
- A `content://` address of Android, such as the one that a file picker gives.
- An `http` or `https` address. The file is downloaded whole before it opens.
- A PDF inside the app: `Image.resolveAssetSource(require('./catalogue.pdf')).uri`.

| Option | |
|---|---|
| `password` | For the files that need one. On Android it needs version 15. |
| `links` | `false` leaves the links of the file out. |
| `onLinkTap` | Gets `href` and `pageIndex` when someone taps a link that leaves the book. |
| `timeout` | Milliseconds without receiving anything of the file before it gives up. `0` or `Infinity` waits forever. Default: `30000`. |
| `signal` | Stops opening the file. |
| `onProgress` | Gets the bytes read and the total of a file that is downloaded. The total is 0 when it is not known. |

`openPdf` gives `pageCount`, the `source` for `FlipBook`, and `close()`, that frees the memory. Call it when the viewer goes away or when another file takes its place, also while pages are being drawn.

## When a file does not open

`openPdf` fails with a `PdfError`. Its `reason` is for your own message:

| `reason` | |
|---|---|
| `password-needed` | It has a password. Ask for it and open the file again. |
| `password-wrong` | It is not that one. |
| `invalid-file` | It is not a PDF, it is cut or damaged, it has no pages, or it is locked with something that is not a password, such as a certificate. |
| `server` | The server did not give it: `status` has the code, such as 404. |
| `connection` | It could not be made, it was lost, or nothing arrived in the time of `timeout`. Also an `http` address, if the app only allows `https`. |
| `old-system` | This version of the system cannot open it: a file with a password before Android 15. |
| `unknown` | Anything else, such as a path that does not exist. |

`cause` has the error of the phone, to investigate.

If you stop it with `signal`, it fails with the reason of the signal, by default an `AbortError`, that is not a `PdfError`.

A page that cannot be drawn has its number and a button to try again, and `onError` of the viewer gets a `PdfError`. The other pages work.

## Links and words

| | Android 15 or later | Older Android |
|---|---|---|
| Links | Yes | No |
| Words for screen readers | Yes | No: each page is only "Page 3 of 40" |
| Files with a password | Yes | No: `old-system` |

- A link to a page of the same file turns to it. But Android does not give them all: only the ones made with a `GoTo` action to a point of the page (`/XYZ`). The ones to a whole page (`/Fit`) and the ones made with `/Dest` are lost, so try the index of your files.
- `http`, `https`, `mailto` and `tel` are for your app: nothing opens unless `onLinkTap` opens it. Without `onLinkTap` they are left out, and so is any other address.
- For screen readers, the name of a link is the words under it. Without them, it is its address, or `#5` for page 5. Android does not give the description that the file may have.
- A scanned PDF has no words: say what it shows somewhere else.

## Pages

Each page is drawn at the width of the screen, up to 2.4 pixels per point. Above 1.5 times of zoom, only the enlarged page is drawn larger, at 2160 pixels, and it is let go afterwards. Only the pages that are mounted have a picture, 6 at most.

The sheet has the proportions of the first page. Pages with others are centered in it.

Android does not draw what was added over a page: stamps, highlights and notes. Before Android 15, the filled fields of a form are missing too. If your file has any, export it again with them as part of the page.
