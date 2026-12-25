import 'dart:math' as math;

import 'package:flutter/foundation.dart';
import 'package:flutter/semantics.dart';
import 'package:flutter/widgets.dart';

import 'book.dart';
import 'tappable.dart';

/// A page of a book made of images.
class ImagePage extends StatelessWidget {
  const ImagePage({
    super.key,
    required this.page,
    required this.sheetRatio,
    required this.index,
    required this.sharp,
    required this.image,
    required this.onError,
    required this.onHotspot,
    required this.locale,
  });

  final BookPage page;

  /// Width divided by height of the sheet: the one of the first page.
  final double sheetRatio;
  final int index;

  /// The page that needs its sharpest image.
  final ValueListenable<int?> sharp;
  final ImageProvider Function(String src) image;
  final void Function(Object error) onError;
  final void Function(Hotspot hotspot) onHotspot;

  /// Language of the book.
  final Locale? locale;

  @override
  Widget build(BuildContext context) {
    final ratio = page.width / page.height;
    final images = [...page.images.where((i) => !i.zoom)]
      ..sort((a, b) => a.width - b.width);
    // A page with other proportions is centered, not stretched. Hotspots
    // follow the image.
    final content = Center(
      child: FractionallySizedBox(
        widthFactor: math.min(1, ratio / sheetRatio),
        heightFactor: math.min(1, sheetRatio / ratio),
        child: LayoutBuilder(
          builder: (context, box) => Stack(
            fit: StackFit.expand,
            alignment: Alignment.topLeft,
            children: [
              if (images.isNotEmpty)
                Semantics(
                  // All of them share the place, so their order must be said.
                  sortKey: const OrdinalSortKey(0),
                  image: true,
                  label: page.alt,
                  child: ValueListenableBuilder(
                    valueListenable: sharp,
                    builder: (_, sharp, _) => _Picture(
                      images: images,
                      best: sharp == index
                          ? page.images.reduce(
                              (a, b) => b.width > a.width ? b : a,
                            )
                          : null,
                      width: box.maxWidth,
                      image: image,
                      onError: onError,
                    ),
                  ),
                ),
              if (page.text case final text?)
                IgnorePointer(
                  child: Semantics(
                    container: true,
                    sortKey: const OrdinalSortKey(1),
                    label: text,
                    child: const SizedBox.expand(),
                  ),
                ),
              for (final spot in page.hotspots)
                Positioned(
                  left: spot.x * box.maxWidth,
                  top: spot.y * box.maxHeight,
                  width: spot.w * box.maxWidth,
                  height: spot.h * box.maxHeight,
                  child: Tappable(
                    label: spot.label,
                    sortKey: const OrdinalSortKey(2),
                    link: spot.href != null && !spot.href!.startsWith('#'),
                    onTap: () => onHotspot(spot),
                  ),
                ),
            ],
          ),
        ),
      ),
    );
    return Semantics(
      container: true,
      explicitChildNodes: true,
      localeForSubtree: locale,
      child: content,
    );
  }
}

/// The smallest image shows while the good one arrives, so the page is never
/// empty.
class _Picture extends StatefulWidget {
  const _Picture({
    required this.images,
    required this.best,
    required this.width,
    required this.image,
    required this.onError,
  });

  /// From the smallest to the largest.
  final List<BookImage> images;

  /// The sharpest one, while the page is enlarged.
  final BookImage? best;
  final double width;
  final ImageProvider Function(String src) image;
  final void Function(Object error) onError;

  @override
  State<_Picture> createState() => _PictureState();
}

class _PictureState extends State<_Picture> {
  int _size = 0;
  bool _ready = false;
  final _failed = <int>{};

  @override
  void dispose() {
    // The small one stays in the cache: it is what a fast reader sees.
    if (_size > 0) widget.image(widget.images[_size].src).evict();
    super.dispose();
  }

  void _choose() {
    // Above 2.4 pixels per point the eye gains nothing and the memory doubles.
    final need =
        widget.width * math.min(MediaQuery.devicePixelRatioOf(context), 2.4);
    final enough = widget.images.indexWhere((i) => i.width >= need);
    final size = enough < 0 ? widget.images.length - 1 : enough;
    // Never back to a smaller one: it is already here.
    if (size <= _size) return;
    if (_size > 0) widget.image(widget.images[_size].src).evict();
    _size = size;
  }

  Widget _show(int size, {ImageFrameBuilder? frame, required Widget failed}) =>
      Image(
        image: widget.image(widget.images[size].src),
        fit: BoxFit.fill,
        width: double.infinity,
        height: double.infinity,
        gaplessPlayback: true,
        excludeFromSemantics: true,
        frameBuilder: frame,
        errorBuilder: (_, error, _) {
          if (size == _size && _failed.add(size)) widget.onError(error);
          return failed;
        },
      );

  @override
  Widget build(BuildContext context) {
    _choose();
    const empty = SizedBox.expand();
    final small = _size == 0 ? empty : _show(0, failed: empty);
    final best = widget.best;
    return Stack(
      fit: StackFit.expand,
      alignment: Alignment.topLeft,
      children: [
        _show(
          _size,
          failed: small,
          frame: (_, child, frame, _) {
            _ready = _ready || frame != null;
            return _ready ? child : small;
          },
        ),
        if (best != null && best != widget.images[_size])
          _Sharp(image: widget.image(best.src), onError: widget.onError),
      ],
    );
  }
}

/// Covers the normal image when it arrives, and leaves the memory with the
/// zoom.
class _Sharp extends StatefulWidget {
  const _Sharp({required this.image, required this.onError});

  final ImageProvider image;
  final void Function(Object error) onError;

  @override
  State<_Sharp> createState() => _SharpState();
}

class _SharpState extends State<_Sharp> {
  bool _ready = false, _failed = false;

  @override
  void dispose() {
    final image = widget.image;
    if (_ready || _failed) {
      image.evict();
    } else {
      // Still arriving. Out of the cache now, a failure would be reported as an
      // error of the app, and nobody waits for it any more.
      final arriving = image.resolve(ImageConfiguration.empty);
      late final ImageStreamListener last;
      last = ImageStreamListener((info, _) {
        info.dispose();
        arriving.removeListener(last);
        image.evict();
      }, onError: (_, _) {});
      arriving.addListener(last);
    }
    super.dispose();
  }

  @override
  Widget build(BuildContext context) => Image(
    image: widget.image,
    fit: BoxFit.fill,
    gaplessPlayback: true,
    excludeFromSemantics: true,
    frameBuilder: (_, child, frame, _) {
      _ready = _ready || frame != null;
      return child;
    },
    errorBuilder: (_, error, _) {
      if (!_failed) widget.onError(error);
      _failed = true;
      return const SizedBox.expand();
    },
  );
}
