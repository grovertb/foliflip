# foliflip_pdf

Opens a PDF in [foliflip](https://github.com/grovertb/foliflip/blob/main/packages/flutter/README.md), with the reader of the system. The file is not uploaded, and there is nothing else to install.

> Not on pub.dev yet. Tried on a phone with Android 13 and on emulators with Android 12 and 16. **The iPhone part is written but has never been compiled or tried.**
>
> ```yaml
> dependencies:
>   foliflip:
>     path: ../foliflip/packages/flutter
>   foliflip_pdf:
>     path: ../foliflip/packages/flutter_pdf
> ```

It needs Flutter 3.41 and Android 7, or later.

## Use

```dart
import 'dart:async';

import 'package:flutter/material.dart';
import 'package:foliflip/foliflip.dart';
import 'package:foliflip_pdf/foliflip_pdf.dart';

class PdfBook extends StatefulWidget {
  const PdfBook({super.key, required this.file});

  /// A path, or an address.
  final String file;

  @override
  State<PdfBook> createState() => _PdfBookState();
}

class _PdfBookState extends State<PdfBook> {
  final viewer = FlipBookController();
  final gone = Completer<void>();
  PdfFile? pdf;
  PdfErrorReason? problem;

  @override
  void initState() {
    super.initState();
    _open();
  }

  Future<void> _open() async {
    try {
      final opened = await openPdf(
        widget.file,
        onLinkTap: (tap) => debugPrint('Open ${tap.href}'),
        abortTrigger: gone.future,
      );
      if (!mounted) return await opened.close();
      setState(() => pdf = opened);
    } on PdfAborted {
      // The widget is gone.
    } on PdfError catch (error) {
      if (mounted) setState(() => problem = error.reason);
    }
  }

  @override
  void dispose() {
    gone.complete();
    pdf?.close();
    viewer.dispose();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) => switch (pdf) {
    null => Center(child: Text(problem?.code ?? 'Opening…')),
    final pdf => FlipBook(
      controller: viewer,
      pageCount: pdf.pageCount,
      pageAspectRatio: pdf.pageAspectRatio,
      renderPage: pdf.renderPage,
      renderZoom: pdf.renderZoom,
    ),
  };
}
```

The file has the options of `FlipBook` with their own names, instead of a widget of its own that would repeat all the others. To show another file in the same place, give `FlipBook` the key `ObjectKey(pdf)`: it begins at its first page.

`file` can be:

- A path, or a `file://` address.
- A `content://` address, what the file picker of Android gives. It is copied first, because not all of them can be read by parts.
- An `http` or `https` address. It is downloaded whole to a temporary file. A release build for Android needs the `INTERNET` permission.

For one of the assets, write its bytes to a file first, as the [example](example/lib/main.dart) does.

| Option | |
|---|---|
| `password` | For the files that need one. |
| `links` | `false` leaves the links of the file out. |
| `onLinkTap` | Gets a `PdfLinkTap`, with `href` and `pageIndex`, when someone taps a link that leaves the book. |
| `timeout` | How long to wait without receiving anything from the server. A slow file that keeps arriving is not given up. `Duration.zero` waits forever. Default: 30 seconds. |
| `onProgress(loaded, total)` | Bytes of the server. The total is `0` when it is not known. |
| `abortTrigger` | A future that stops opening when it ends. `openPdf` fails with a `PdfAborted`. |

Call `close()` when the viewer is gone. It frees the memory and deletes the temporary file, and so does leaving the app with the back button. What an app left when it was killed is deleted the next time that it opens a file.

## When a file does not open

`openPdf` fails with a `PdfError`. Its `reason` is for your own message:

| `reason` | |
|---|---|
| `passwordNeeded` | It has a password. Ask for it and open the file again. |
| `passwordWrong` | It is not that one. |
| `invalidFile` | It is not a PDF, it is cut or damaged, it has no pages, or it is locked with something that is not a password. |
| `server` | The server did not give it: `status` has the code, such as 404. |
| `connection` | It could not be made, it was lost, nothing arrived in the time of `timeout`, or what arrived is badly compressed. |
| `oldSystem` | It has a password, and Android is older than 15. |
| `unknown` | Anything else, such as a path that does not exist. |

`cause` has the error of the system, to investigate.

A page that cannot be drawn shows its number and a button to try again, and `onError` of the viewer gets the error.

## Links

- The ones to a page of the same file turn to it, with the `controller` of the `FlipBook`. Without a controller they are left out.
- `http`, `https`, `mailto` and `tel` go to `onLinkTap`. The viewer never opens them: do it there, for example with `url_launcher`. Without `onLinkTap` they are left out.
- Any other address is left out.

Android gives the links from version 15. On older ones there are none, and the rest works.

**Android does not give all the links to pages**, only the ones that go to an exact point of the page. The ones that say "the whole page" are lost, and so are those written without an action. Try your file. If its index does not answer, save it again with another program, or add buttons that call `goTo`.

## Pages

Each page is drawn at the width of the screen, up to 2.4 pixels per point, on white. Above 1.5 times of zoom, only the enlarged page is drawn larger, at 2160 pixels or more, and let go afterwards. If there is no memory for it, the normal one stays.

They are drawn one at a time, the open ones first, out of the thread of the app. Only the mounted pages are in memory: three in single page, six in pairs.

The sheet has the proportions of the first page. Pages with others are centered in it. The text cannot be selected or copied.

Android does not draw what was added over a page: stamps, highlights and notes. Before Android 15, the filled fields of a form are missing too. If your file has any, export it again with them as part of the page.

From Android 15 a screen reader gets the words of each page. On older ones, and in a scanned PDF, it only gets the page number: say what the page shows somewhere else.

## License

MIT © Grover Trujillo Benites and contributors
