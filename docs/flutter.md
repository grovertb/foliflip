# Flutter

[En español](es/flutter.md)

A widget written in Dart, not a web view. It has no dependencies, and needs neither Material nor Cupertino.

> Early version, not on pub.dev yet. Tried on two Android phones, at 60 and 120 Hz, one of them also with TalkBack. Not yet on an iPhone.

## Install

You need Flutter 3.38.1 or later. Until the first release, use it from a copy of the repository, in `pubspec.yaml`:

```yaml
dependencies:
  foliflip:
    path: ../foliflip/packages/flutter
```

## First example

This is a whole `lib/main.dart`:

```dart
import 'package:flutter/material.dart';
import 'package:foliflip/foliflip.dart';

void main() => runApp(const MaterialApp(home: Album()));

class Album extends StatefulWidget {
  const Album({super.key});

  @override
  State<Album> createState() => _AlbumState();
}

class _AlbumState extends State<Album> {
  final viewer = FlipBookController();

  @override
  void dispose() {
    viewer.dispose();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) => Scaffold(
    body: SafeArea(
      child: Column(
        children: [
          Expanded(
            child: FlipBook(
              controller: viewer,
              pageCount: 8,
              renderPage: (context, pageIndex) => Column(
                mainAxisAlignment: MainAxisAlignment.center,
                children: [
                  Text('Page ${pageIndex + 1}'),
                  ElevatedButton(
                    onPressed: () => debugPrint('Buy $pageIndex'),
                    child: const Text('Buy'),
                  ),
                ],
              ),
            ),
          ),
          TextButton(
            onPressed: () => viewer.goTo(0),
            child: const Text('Cover'),
          ),
        ],
      ),
    ),
  );
}
```

`FlipBook` fills the space it gets, which needs a limit in both directions. Inside a `Column` or a list, put it in an `Expanded` or a `SizedBox`.

## A book from a JSON file

It is [the same file](books.md) as on the web, with its images and its places to tap. This one is inside the app, with `assets/book.json` and its images listed in `pubspec.yaml`:

```dart
import 'dart:convert';

import 'package:flutter/services.dart';
import 'package:flutter/widgets.dart';
import 'package:foliflip/foliflip.dart';

const _json = 'assets/book.json';

class Catalogue extends StatefulWidget {
  const Catalogue({super.key});

  @override
  State<Catalogue> createState() => _CatalogueState();
}

class _CatalogueState extends State<Catalogue> {
  Map<String, dynamic>? book;

  @override
  void initState() {
    super.initState();
    _load();
  }

  Future<void> _load() async {
    final json = jsonDecode(await rootBundle.loadString(_json));
    if (mounted) setState(() => book = json as Map<String, dynamic>);
  }

  @override
  Widget build(BuildContext context) => book == null
      ? const SizedBox.expand()
      : FlipBook(
          book: book,
          baseUrl: _json,
          imageProvider: AssetImage.new,
          onHotspotTap: (tap) {
            if (tap.hotspot.data case final data?) {
              debugPrint('Add ${data['sku']}');
            }
          },
        );
}
```

For a book on a server, `baseUrl` is the complete address of the JSON, and `imageProvider` is not needed. Two things to know then:

- A release build for Android needs the `INTERNET` permission in `android/app/src/main/AndroidManifest.xml`. Without it the images only show while you develop.
- Flutter does not keep network images on disk. To do so, give in `imageProvider` the one of a package that does.

Keep the same `book` between builds: a new one is read again.

### Mistakes in the file

A book with a mistake throws a `BookError` when the viewer is built. To handle it, call `parseBook` before. `book` also takes its result, and does not check it again:

```dart
import 'package:flutter/foundation.dart';
import 'package:foliflip/foliflip.dart';

Book? readBook(Object? json) {
  try {
    return parseBook(json);
  } on BookError catch (error) {
    debugPrint('${error.path} ${error.problem}'); // pages[3].height …
    return null;
  }
}
```

`onError` tells which image failed. Without it, Flutter reports the error.

Until an image arrives, the page shows its number. If the good one fails, the page has a button to try again, and it also tries when the reader gets to it.

## Live pages

`renderPage` builds a page, as in the first example. Its buttons work, a slider keeps its drag, and a list inside a page scrolls.

Only the open pages and their neighbours stay mounted: three in single page, six in pairs. The others lose their state, so keep an order or a form above `FlipBook`. Nothing is rebuilt while the sheet moves.

A vertical move scrolls what is around the book, unless it starts on a corner. A map inside a page may lose the finger to the sheet: pass it an `EagerGestureRecognizer` in its `gestureRecognizers`.

### Pictures that take time

If `renderPage` draws a picture that is not ready yet, return a `PageWaiting` until it is. It shows the page number and, with an `error`, the button to try again, as the images of a book:

```dart
import 'package:flutter/widgets.dart';
import 'package:foliflip/foliflip.dart';

Widget page(int pageIndex, Widget? picture, Object? error, VoidCallback load) =>
    picture ??
    PageWaiting(pageIndex: pageIndex, error: error, onWanted: load);
```

`onWanted` is called when the reader gets to the page, and when the button is touched. Each new `error` goes to `onError`.

`renderZoom` builds a sharper picture over the page in the middle, while it is enlarged more than 1.5 times. Touches go to the page below.

## PDF files

[`foliflip_pdf`](../packages/flutter_pdf/README.md) opens them with the reader of the system, from a path or an address. It is another package, so an app with images does not carry it. It needs Flutter 3.41 or later:

```yaml
dependencies:
  foliflip:
    path: ../foliflip/packages/flutter
  foliflip_pdf:
    path: ../foliflip/packages/flutter_pdf
```

```dart
import 'package:flutter/widgets.dart';
import 'package:foliflip/foliflip.dart';
import 'package:foliflip_pdf/foliflip_pdf.dart';

/// `pdf` is what `await openPdf(pathOrAddress)` gives. Call its `close()` when
/// the viewer is gone.
Widget pdfBook(PdfFile pdf, FlipBookController viewer) => FlipBook(
  key: ObjectKey(pdf),
  controller: viewer,
  pageCount: pdf.pageCount,
  pageAspectRatio: pdf.pageAspectRatio,
  renderPage: pdf.renderPage,
  renderZoom: pdf.renderZoom,
);
```

- `openPdf` fails with a `PdfError`, and its `reason` says why: a password, a damaged file, the server or the connection.
- Links, passwords and the words for screen readers need Android 15. On older versions the pages are seen, without them.
- Android does not draw [what was added over a page](../packages/flutter_pdf/README.md#pages), such as a stamp or a highlight.
- Android only gives part of the links to pages. [See which](../packages/flutter_pdf/README.md#links).
- The viewer never opens a web link: `onLinkTap` tells your app.
- **On iPhone it is written, but it has never been compiled or tried.**

## Hotspots

They are included. `onHotspotTap` gets every tap.

| The hotspot has | `tap.href` | What happens |
|---|---|---|
| `"href": "#drills"` | `null` | The viewer goes to that page |
| Any other `href` | The complete address | Your app opens it, for example with `url_launcher` |
| Only `data` | `null` | Your app reads `tap.hotspot.data` |

## Two pages and right to left

With `FlipBookSpread.auto` it shows two pages from about 725 px wide, when they fit: a tablet, or some phones on their side. `single` and `double` fix it. The first page stands alone, as a cover; `cover: false` pairs it with the second.

```dart
import 'package:flutter/widgets.dart';
import 'package:foliflip/foliflip.dart';

class Manga extends StatelessWidget {
  const Manga({super.key});

  @override
  Widget build(BuildContext context) => FlipBook(
    pageCount: 20,
    spread: FlipBookSpread.double,
    direction: TextDirection.rtl,
    renderPage: (context, i) => Center(child: Text('${i + 1}')),
  );
}
```

A JSON book can say its `direction` and its `cover`, and the options win. The direction does not follow the `Directionality` of the app.

## Zoom

Pinch, double tap, two buttons, the trackpad, the `+`, `-` and `Escape` keys, and Ctrl with the wheel, up to 4 times. While enlarged, one finger, the wheel or the arrows move the book and never turn it. Turning the page in another way goes back to the normal size. Turn it off with `zoom: false`.

- Above 1.5 times, the page in the middle gets its largest image. Give it one of 2160 pixels [with `"use": "zoom"`](books.md#images), so that it is not used before.
- Live pages are sharp as they are. For the ones that are pictures, there is [`renderZoom`](#pictures-that-take-time).
- A double tap on a hotspot or a button does not zoom, so they answer at once. With `tapToTurn`, no double tap does.

## Accessibility

- A screen reader finds the open pages, one after the other, each with its name, "Page 3 of 40", its `alt`, its `text` and its hotspots. The others are hidden.
- The page number can be adjusted to turn the page, and the new one is announced.
- With a keyboard, the arrows, Page Up, Page Down, Home and End turn the pages when the book has the focus.
- With reduced motion, the pages fade instead of folding. The sheet still follows the finger.
- What is in `renderPage` is yours: give its buttons a name.
- With `controls: false`, add your own buttons that call `next()` and `prev()`. Dragging cannot be the only way to turn.

The texts are in English. Translate them with `labels`:

```dart
import 'package:foliflip/foliflip.dart';

final labels = FlipBookLabels(
  previous: 'Página anterior',
  next: 'Página siguiente',
  zoomIn: 'Acercar',
  zoomOut: 'Alejar',
  retry: 'Reintentar',
  pages: (n, total) => n.length > 1
      ? 'Páginas ${n[0]} y ${n[1]} de $total'
      : 'Página ${n[0]} de $total',
);
```

Without a JSON book, add `book` to them, the name of the whole.

## Options

Give a `book`, or `pageCount` with `renderPage`.

| Option | Default | |
|---|---|---|
| `controller` | | Turns the pages from outside |
| `book` | | What `jsonDecode` returns for a [book](books.md) |
| `baseUrl` | `''` | Address of that JSON. Its images and links are relative to it |
| `imageProvider(url)` | `NetworkImage` | Loads an image of the book |
| `pageCount` | | |
| `renderPage(context, pageIndex)` | | Builds a page |
| `renderZoom(context, pageIndex)` | | Builds a sharper picture over an enlarged page |
| `pageAspectRatio` | `0.7071` | Width divided by height. A book uses the one of its first page |
| `initialPageIndex` | `0` | Only read at the start |
| `spread` | `FlipBookSpread.auto` | `auto`, `single` or `double` |
| `direction` | What the book says, or `TextDirection.ltr` | `TextDirection.rtl` for Arabic, Hebrew or manga |
| `cover` | What the book says, or `true` | The first page stands alone |
| `drag` | `true` | |
| `zoom` | `true` | |
| `tapToTurn` | `false` | A tap turns the page |
| `motion` | `FlipBookMotion.auto` | `auto` follows the device; `full` or `reduced` |
| `controls` | `true` | Buttons and page number |
| `labels` | English | `book`, `previous`, `next`, `zoomIn`, `zoomOut`, `retry` and `pages` |

| Event | Gets |
|---|---|
| `onPageChange` | `pageIndex`, `visiblePages` |
| `onTurnStart` | `from`, `to` |
| `onTurnEnd` | `pageIndex`, and `completed`, false when the sheet went back |
| `onHotspotTap` | `hotspot`, `pageIndex`, `href` |
| `onError` | `error`, `pageIndex` |

`FlipBookController` has `pageIndex`, `visiblePages`, `next()`, `prev()` and `goTo(pageIndex)`. The three methods accept `animate: false`. It is a `ChangeNotifier`, so a `ListenableBuilder` can show the open page. Page numbers start at 0 in the code, and at 1 in the labels.

## What the web version has and this one does not

- The corner that lifts when the mouse is near.
- `preventDefault()` in `onHotspotTap`: a link is never opened for you, and one to `#page` always turns.
- `goTo` in `renderPage`: use the one of the controller.
- `plugins` and `update()`. Here you build the widget again with other options.

The [example](../packages/flutter/example/README.md) is a catalogue in one page, two pages and right to left.
