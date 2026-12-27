// Port of @foliflip/fold/book. Strict with what would break the viewer,
// tolerant with fields it does not know.
import 'dart:ui' show TextDirection;

/// One size of the picture of a page.
class BookImage {
  /// Creates an image.
  const BookImage({required this.width, required this.src, this.zoom = false});

  /// In pixels.
  final int width;

  /// Relative to the JSON, or https.
  final String src;

  /// Only downloaded for a page that is enlarged.
  final bool zoom;
}

/// A place of the page that can be touched.
class Hotspot {
  /// Creates a hotspot.
  const Hotspot({
    required this.id,
    required this.x,
    required this.y,
    required this.w,
    required this.h,
    required this.label,
    this.href,
    this.data,
  });

  /// Unique in its page.
  final String id;

  /// Fractions of the page image, from 0 to 1, measured from its top left.
  final double x, y, w, h;

  /// What a screen reader says.
  final String label;

  /// https, http, mailto, tel, a relative path, or #id to go to a page of the book.
  final String? href;

  /// Free data for the app.
  final Map<String, dynamic>? data;
}

/// A page of a [Book].
class BookPage {
  /// Creates a page.
  const BookPage({
    required this.id,
    required this.width,
    required this.height,
    this.alt = '',
    this.text,
    this.images = const [],
    this.hotspots = const [],
  });

  /// Unique in the book.
  final String id;

  /// Only their proportion matters.
  final double width, height;

  /// Description of the image.
  final String alt;

  /// Plain text of the whole page, for screen readers.
  final String? text;

  /// The same picture in several sizes. A blank page has none.
  final List<BookImage> images;

  /// Places that can be touched.
  final List<Hotspot> hotspots;
}

/// A book that has been checked. See [parseBook], which is the way to get one:
/// one made by hand is not checked.
class Book {
  /// Creates a book.
  const Book({
    required this.title,
    required this.pages,
    this.lang,
    this.direction,
    this.cover,
  });

  /// Name of the book.
  final String title;

  /// Language of its texts, for example `es-PE`.
  final String? lang;

  /// Reading direction.
  final TextDirection? direction;

  /// In pairs, leaves the first page alone.
  final bool? cover;

  /// Always in reading order.
  final List<BookPage> pages;
}

/// The book is not valid.
class BookError implements Exception {
  /// Creates the error.
  const BookError(this.path, this.problem);

  /// Where, for example `pages[3].height`. Empty for the whole book.
  final String path;

  /// What is wrong there.
  final String problem;

  @override
  String toString() =>
      'BookError: foliflip: ${path.isEmpty ? 'the book' : path} $problem';
}

final _scheme = RegExp('^([a-z][a-z0-9+.-]*):', caseSensitive: false);
final _noHost = RegExp(r'^https?:(?!\/\/)', caseSensitive: false);
final _strange = RegExp(r'[\s\\\u0000-\u001f\u007f]');
final _id = RegExp(r'^[A-Za-z0-9][\w-]{0,63}$');

String? _schemeOf(String url) =>
    _scheme.firstMatch(url)?.group(1)!.toLowerCase();
bool _odd(String url) =>
    url.isEmpty ||
    _noHost.hasMatch(url) ||
    _strange.hasMatch(url) ||
    url.startsWith('//');

/// Returns the link when its scheme is allowed, or null.
String? safeHref(String href) {
  final s = _schemeOf(href);
  final allowed =
      s == null || const ['https', 'http', 'mailto', 'tel'].contains(s);
  return _odd(href) || !allowed ? null : href;
}

/// Resolves a path against the address of the JSON, which can be the key of an
/// asset: `Uri.resolve` changes some of those.
String resolveUrl(String url, [String base = '']) {
  if (_schemeOf(url) != null) return url;
  final start = RegExp(
    r'^([a-z][a-z0-9+.-]*:\/\/[^/?#]*)?([^?#]*)',
    caseSensitive: false,
  ).firstMatch(base)!;
  final origin = start.group(1) ?? '';
  final folder = start.group(2)!;
  if (url.isEmpty || url[0] == '#' || url[0] == '?') {
    return origin + folder + url;
  }
  final whole = url[0] == '/'
      ? url
      : folder.substring(0, folder.lastIndexOf('/') + 1) + url;
  final cut = whole.indexOf(RegExp('[?#]'));
  final rest = cut < 0 ? '' : whole.substring(cut);
  final parts = (cut < 0 ? whole : whole.substring(0, cut)).split('/');
  // An absolute path keeps its first slash, however many ".." follow.
  final rooted = origin.isNotEmpty || parts.first.isEmpty;
  if (parts.first.isEmpty) parts.removeAt(0);
  final out = <String>[];
  for (final (i, part) in parts.indexed) {
    final up = part == '..';
    if (up && out.isNotEmpty && out.last != '..') {
      out.removeLast();
    } else if (up ? !rooted : part != '.') {
      out.add(part);
    }
    if (i == parts.length - 1 && (up || part == '.')) out.add('');
  }
  return origin + (rooted ? '/' : '') + out.join('/') + rest;
}

Never _fail(String path, String problem) => throw BookError(path, problem);

Map<Object?, Object?> _object(Object? v, String path) =>
    v is Map ? v : _fail(path, 'must be an object');

List<Object?> _list(Object? v, String path, int min, int max) =>
    v is List && v.length >= min && v.length <= max
    ? v
    : _fail(path, 'must be a list of $min to $max items');

String _text(Object? v, String path) =>
    v is String && v.trim().isNotEmpty ? v : _fail(path, 'must be a text');

num _number(Object? v, String path, int min, int max) =>
    v is num && v >= min && v <= max
    ? v
    : _fail(path, 'must be a number from $min to $max');

String _name(Object? v, String path, Set<String> used) {
  if (v is! String || !_id.hasMatch(v)) {
    _fail(path, 'must have only letters, numbers, - and _');
  }
  if (!used.add(v)) _fail(path, 'is repeated: $v');
  return v;
}

/// Checks a decoded JSON and returns it typed. Throws a [BookError] with the
/// place of the problem.
Book parseBook(Object? value) {
  final book = _object(value, '');
  final format = book['format'];
  if (format is num && format > 1) {
    _fail('format', '$format needs a newer version of the viewer');
  }
  if (format != 1) _fail('format', 'must be 1');
  final title = _text(book['title'], 'title');
  final lang = book.containsKey('lang') ? _text(book['lang'], 'lang') : null;
  final direction = book['direction'];
  if (book.containsKey('direction') &&
      direction != 'ltr' &&
      direction != 'rtl') {
    _fail('direction', 'must be "ltr" or "rtl"');
  }
  final cover = book['cover'];
  if (book.containsKey('cover') && cover is! bool) {
    _fail('cover', 'must be true or false');
  }

  final ids = <String>{};
  final jumps = <(String, String)>[];
  final pages = [
    for (final (i, page) in _list(book['pages'], 'pages', 1, 1000).indexed)
      _page(page, 'pages[$i]', ids, jumps),
  ];
  // Checked at the end: a link can go to a later page.
  for (final (target, path) in jumps) {
    if (!ids.contains(target)) {
      _fail(path, 'goes to a page that does not exist: $target');
    }
  }
  return Book(
    title: title,
    lang: lang,
    direction: switch (direction) {
      'ltr' => TextDirection.ltr,
      'rtl' => TextDirection.rtl,
      _ => null,
    },
    cover: cover as bool?,
    pages: pages,
  );
}

BookPage _page(
  Object? value,
  String at,
  Set<String> ids,
  List<(String, String)> jumps,
) {
  final page = _object(value, at);
  final id = _name(page['id'], '$at.id', ids);
  final width = _number(page['width'], '$at.width', 1, 20000).toDouble();
  final height = _number(page['height'], '$at.height', 1, 20000).toDouble();
  final text = page['text'];
  if (page.containsKey('text') && text is! String) {
    _fail('$at.text', 'must be a text');
  }
  if (page['blank'] == true) {
    if (page.containsKey('images') || page.containsKey('hotspots')) {
      _fail(at, 'is blank, so it cannot have images or hotspots');
    }
    return BookPage(
      id: id,
      width: width,
      height: height,
      text: text as String?,
    );
  }
  final alt = _text(page['alt'], '$at.alt');

  final widths = <int>{};
  final images = [
    for (final (j, image) in _list(page['images'], '$at.images', 1, 8).indexed)
      _image(image, '$at.images[$j]', widths),
  ];
  if (images.every((image) => image.zoom)) {
    _fail('$at.images', 'needs one image that is not only for zoom');
  }

  final names = <String>{};
  return BookPage(
    id: id,
    width: width,
    height: height,
    alt: alt,
    text: text as String?,
    images: images,
    hotspots: [
      if (page.containsKey('hotspots'))
        for (final (j, spot) in _list(
          page['hotspots'],
          '$at.hotspots',
          0,
          200,
        ).indexed)
          _hotspot(spot, '$at.hotspots[$j]', names, jumps),
    ],
  );
}

BookImage _image(Object? value, String at, Set<int> widths) {
  final image = _object(value, at);
  final width = _number(image['width'], '$at.width', 16, 4096);
  if (width != width.truncate()) _fail('$at.width', 'must be a whole number');
  if (!widths.add(width.toInt())) _fail('$at.width', 'is repeated: $width');
  final src = _text(image['src'], '$at.src');
  final s = _schemeOf(src);
  if (_odd(src) || src[0] == '#' || (s != null && s != 'https')) {
    _fail('$at.src', 'must be a relative path or start with https://');
  }
  return BookImage(
    width: width.toInt(),
    src: src,
    zoom: image['use'] == 'zoom',
  );
}

Hotspot _hotspot(
  Object? value,
  String at,
  Set<String> names,
  List<(String, String)> jumps,
) {
  final spot = _object(value, at);
  final id = _name(spot['id'], '$at.id', names);
  final label = _text(spot['label'], '$at.label');
  final [x, y, w, h] = [
    for (final k in const ['x', 'y', 'w', 'h'])
      _number(spot[k], '$at.$k', 0, 1).toDouble(),
  ];
  if (w == 0 || h == 0) _fail(at, 'has no size');
  // Room for the rounding of decimals.
  if (x + w > 1.000001 || y + h > 1.000001) _fail(at, 'goes out of the page');
  final hasHref = spot.containsKey('href');
  Map<String, dynamic>? data;
  if (spot.containsKey('data')) {
    data = _object(spot['data'], '$at.data').cast<String, dynamic>();
  } else if (!hasHref) {
    _fail(at, 'needs href or data');
  }
  String? href;
  if (hasHref) {
    href = _text(spot['href'], '$at.href');
    if (safeHref(href) == null) _fail('$at.href', 'is not an allowed link');
    if (href[0] == '#') jumps.add((href.substring(1), '$at.href'));
  }
  return Hotspot(
    id: id,
    x: x,
    y: y,
    w: w,
    h: h,
    label: label,
    href: href,
    data: data,
  );
}
