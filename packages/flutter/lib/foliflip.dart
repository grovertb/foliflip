/// Page-flip viewer with a realistic fold. Pages can be images or live widgets.
library;

export 'src/book.dart'
    show Book, BookError, BookImage, BookPage, Hotspot, parseBook, resolveUrl;
export 'src/flip_book.dart' show FlipBook, FlipBookController;
export 'src/options.dart';
export 'src/waiting.dart' show PageWaiting;
