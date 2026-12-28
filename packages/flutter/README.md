# foliflip

Flipbook viewer with a realistic page fold. Pages can be images or live widgets, with working buttons. No dependencies, and no Material or Cupertino.

> Not on pub.dev yet. Until the first release, use it from a copy of the repository:
>
> ```yaml
> dependencies:
>   foliflip:
>     path: ../foliflip/packages/flutter
> ```

It fills the space it gets, which needs a limit in both directions: a `SizedBox` or an `Expanded`.

## Live pages

```dart
import 'package:flutter/widgets.dart';
import 'package:foliflip/foliflip.dart';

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
  Widget build(BuildContext context) => FlipBook(
    controller: viewer,
    pageCount: 12,
    pageAspectRatio: 0.7071,
    renderPage: (context, pageIndex) => Center(child: Text('Page ${pageIndex + 1}')),
    onPageChange: (e) => debugPrint('${e.pageIndex}'),
  );
}
```

`viewer.next()`, `viewer.prev()` and `viewer.goTo(5, animate: false)` turn the pages from outside.

Only the open pages and their neighbours stay mounted: three in single page, six in pairs. Those keep their state during the turns, and nothing is rebuilt while the sheet moves.

## A book from a JSON file

```dart
FlipBook(
  book: book, // what jsonDecode or parseBook returns
  baseUrl: 'https://example.com/catalogue/book.json', // images and links are relative to it
  onHotspotTap: (tap) {
    if (tap.hotspot.data case final data?) debugPrint('Add ${data['sku']}');
  },
)
```

It is [the same file](https://github.com/grovertb/foliflip/blob/main/docs/books.md) of the web viewer. The smallest image shows while the right one arrives.

- A hotspot with `"href": "#p5"` goes to that page, and `tap.href` is null. Any other link arrives complete in `tap.href`, and your app opens it.
- A book with a mistake throws a `BookError` whose `path` says where, such as `pages[3].height`. To handle it, call `parseBook` before and give its result in `book`.
- Flutter does not keep network images on disk. Use a package that does in `imageProvider: (url) => ...`. For a book inside the app, `baseUrl: 'assets/book.json'` and `imageProvider: AssetImage.new`.
- A page shows its number until an image arrives. If the good one fails, it has a button to try again, and `onError` tells which one it was.

## Options

| Option | Default | |
|---|---|---|
| `initialPageIndex` | `0` | Only read at the start |
| `spread` | `auto` | Two pages from about 725 px wide when they fit, `single` or `double` |
| `direction` | the book's, or `ltr` | |
| `cover` | the book's, or `true` | The first page stands alone |
| `drag` | `true` | |
| `tapToTurn` | `false` | Pages can have buttons |
| `zoom` | `true` | See below |
| `motion` | `auto` | Follows the setting of the device; `full` or `reduced` |
| `controls` | `true` | Previous, next and zoom buttons, with the page number |
| `labels` | English | `FlipBookLabels`, to translate the texts |
| `renderZoom` | | Builds a sharper picture over an enlarged page of `renderPage` |
| `onPageChange`, `onTurnStart`, `onTurnEnd` | | |

A vertical move scrolls what is around the book, unless it starts on a corner. A map inside a page may lose the drag to the sheet: give it an `EagerGestureRecognizer`.

## Zoom

Pinch, double tap, two buttons, the `+`, `-` and `Escape` keys, the trackpad, and Ctrl with the wheel, up to 4 times. While enlarged, one finger, the wheel or the arrows move the book and never turn it. Turning with a button, the controller or Page Down goes back to normal size.

Above 1.5 times it asks for the largest image of the page, only for that page, and lets it go afterwards. Give it one of 2160 pixels with `"use": "zoom"`, so that it is not used before. Live pages are sharp as they are. If yours are pictures that you draw, `renderZoom` builds a sharper one over the page while it is enlarged.

A double tap on a hotspot or on a button of a page does not zoom, so they answer at once. With `tapToTurn` no double tap does. Turn it all off with `zoom: false`.

## Accessibility

A screen reader gets only the open pages, their text and their hotspots. A turn tells the new page number, which can also be adjusted to turn the page. Arrows, Page Up, Page Down, Home and End work when the book has the focus. With reduced motion the pages fade instead of folding.

If you hide the buttons with `controls: false`, give others that call `next()` and `prev()`.

## Not included

The corner that lifts when the mouse gets close, which the web viewer has. PDF files are opened by another package, [`foliflip_pdf`](https://github.com/grovertb/foliflip/blob/main/packages/flutter_pdf/README.md).

Needs Flutter 3.38.1 or later. The [example](example) is a catalogue in one page, two pages and right to left.

## License

MIT © Grover Trujillo Benites and contributors
