import 'book.dart';

/// How many pages are seen at once.
enum FlipBookSpread {
  /// Two pages from about 725 px wide, when they fit.
  auto,

  /// Always one.
  single,

  /// Always two.
  double,
}

/// How much the pages move.
enum FlipBookMotion {
  /// Follows the setting of the device.
  auto,

  /// Always folds.
  full,

  /// Pages fade instead of folding. The sheet still follows the finger.
  reduced,
}

/// Texts of the viewer, to translate them.
class FlipBookLabels {
  /// Texts that are not given stay in English.
  const FlipBookLabels({
    this.book,
    this.previous = 'Previous page',
    this.next = 'Next page',
    this.pages = _pages,
    this.zoomIn = 'Zoom in',
    this.zoomOut = 'Zoom out',
    this.retry = 'Try again',
  });

  /// Accessible name of the viewer. Default: the title of the book.
  final String? book;

  /// Name of the button that goes back.
  final String previous;

  /// Name of the button that goes forward.
  final String next;

  /// Page numbers start at 1. Gets one number, or two when a pair is visible.
  final String Function(List<int> numbers, int total) pages;

  /// Name of the button that enlarges the book.
  final String zoomIn;

  /// Name of the button that makes it smaller again.
  final String zoomOut;

  /// Button over a page whose picture did not arrive.
  final String retry;

  static String _pages(List<int> n, int total) => n.length > 1
      ? 'Pages ${n[0]} and ${n[1]} of $total'
      : 'Page ${n.isEmpty ? 0 : n[0]} of $total';
}

/// What `onPageChange` gets.
class PageChange {
  /// Creates the event.
  const PageChange({required this.pageIndex, required this.visiblePages});

  /// The last page asked for or, after a gesture or a button, the first
  /// visible one.
  final int pageIndex;

  /// One index, or two in a pair.
  final List<int> visiblePages;
}

/// What `onTurnStart` gets.
class TurnStart {
  /// Creates the event.
  const TurnStart({required this.from, required this.to});

  /// First visible page before the turn.
  final int from;

  /// The page it leads to.
  final int to;
}

/// What `onTurnEnd` gets.
class TurnEnd {
  /// Creates the event.
  const TurnEnd({required this.pageIndex, required this.completed});

  /// The page where the book is now.
  final int pageIndex;

  /// False when the sheet went back.
  final bool completed;
}

/// What `onError` gets.
class FlipBookError {
  /// Creates the event.
  const FlipBookError({required this.error, required this.pageIndex});

  /// What the image provider threw, or what a `PageWaiting` got.
  final Object error;

  /// The page that failed.
  final int pageIndex;
}

/// What `onHotspotTap` gets.
class HotspotTap {
  /// Creates the event.
  const HotspotTap({required this.hotspot, required this.pageIndex, this.href});

  /// The place that was tapped.
  final Hotspot hotspot;

  /// The page it is on.
  final int pageIndex;

  /// Complete address of the link, for the app to open. Null when the hotspot
  /// only has data, or goes to a page of the book: the viewer does that alone.
  final String? href;
}
