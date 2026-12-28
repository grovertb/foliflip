import 'dart:ui';

/// What `onLinkTap` gets.
class PdfLinkTap {
  /// Creates the event.
  const PdfLinkTap({required this.href, required this.pageIndex});

  /// Complete address of the link, for the app to open.
  final String href;

  /// The page it is on.
  final int pageIndex;
}

/// A place of a page that opens an address or goes to another page.
class PdfLink {
  const PdfLink({
    this.href,
    this.page,
    required this.label,
    required this.lines,
  });

  /// An address, or else the [page] it goes to, from 0.
  final String? href;
  final int? page;

  /// What a screen reader says.
  final String label;

  /// Where its words are, one place for each line, in parts of the page: 0.5
  /// is the middle.
  final List<Rect> lines;

  /// For the keyboard and screen readers.
  Rect get whole => lines.reduce((a, b) => a.expandToInclude(b));
}

// Many files leave out the start of the address. The web version adds the same.
final _short = RegExp(r'^www\..*\.');
const _allowed = ['http:', 'https:', 'mailto:', 'tel:'];
const _page = Rect.fromLTRB(0, 0, 1, 1);

/// The links that can be used, of all that the system found in a page.
///
/// Each one has `to`, an address or the index of a page; `bounds`, with left,
/// top, right and bottom of each line in parts of the page; and `words`, the
/// ones under it, when they are known.
List<PdfLink> usefulLinks(List<Object?> found, int pageCount) {
  final links = <PdfLink>[];
  for (final link in found.cast<Map<Object?, Object?>>()) {
    final to = link['to'];
    final href = to is! String
        ? null
        : _short.hasMatch(to)
        ? 'http://$to'
        : to;
    final page = to is int ? to : null;
    if (href != null
        ? !_allowed.any(href.toLowerCase().startsWith)
        : page == null || page < 0 || page >= pageCount) {
      continue;
    }
    final bounds = (link['bounds']! as List<Object?>).cast<double>();
    final lines = [
      for (var i = 0; i + 3 < bounds.length; i += 4)
        Rect.fromLTRB(
          bounds[i],
          bounds[i + 1],
          bounds[i + 2],
          bounds[i + 3],
        ).intersect(_page),
    ].where((line) => line.width > 0 && line.height > 0).toList();
    if (lines.isEmpty) continue;
    final words = (link['words'] as String? ?? '').trim();
    links.add(
      PdfLink(
        href: href,
        page: page,
        label: words.isNotEmpty ? words : href ?? '#${page! + 1}',
        lines: lines,
      ),
    );
  }
  return links;
}
