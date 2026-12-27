import 'dart:math' as math;

import 'package:flutter/foundation.dart';
import 'package:flutter/semantics.dart';
import 'package:flutter/widgets.dart';

import 'book.dart';
import 'tappable.dart';

/// A page of a book made of images.
class ImagePage extends StatefulWidget {
  const ImagePage({
    super.key,
    required this.page,
    required this.sheetRatio,
    required this.index,
    required this.sharp,
    required this.open,
    required this.retry,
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

  /// The pages that are open.
  final ValueListenable<List<int>> open;

  /// Text of the button to load the image again.
  final String retry;
  final ImageProvider Function(String src) image;
  final void Function(Object error) onError;
  final void Function(Hotspot hotspot) onHotspot;

  /// Language of the book.
  final Locale? locale;

  @override
  State<ImagePage> createState() => _ImagePageState();
}

class _ImagePageState extends State<ImagePage> {
  bool _failed = false;

  /// How many times the images were asked for again.
  int _tries = 0;
  bool _open = false;

  @override
  void initState() {
    super.initState();
    _open = widget.open.value.contains(widget.index);
    widget.open.addListener(_opened);
  }

  @override
  void dispose() {
    widget.open.removeListener(_opened);
    super.dispose();
  }

  /// It may have failed before the reader got here.
  void _opened() {
    final was = _open;
    _open = widget.open.value.contains(widget.index);
    if (_open && !was && _failed) _again();
  }

  void _again() => setState(() {
    _failed = false;
    _tries++;
  });

  @override
  Widget build(BuildContext context) {
    final ImagePage(:page, :sheetRatio, :index, :sharp, :image, :locale) =
        widget;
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
                      key: ValueKey(_tries),
                      number: index + 1,
                      images: images,
                      best: sharp == index
                          ? page.images.reduce(
                              (a, b) => b.width > a.width ? b : a,
                            )
                          : null,
                      width: box.maxWidth,
                      image: image,
                      onError: widget.onError,
                      onFailed: (failed) {
                        if (failed != _failed) setState(() => _failed = failed);
                      },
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
                    onTap: () => widget.onHotspot(spot),
                  ),
                ),
              if (_failed)
                Center(
                  child: Padding(
                    // Under the number of the page.
                    padding: const EdgeInsets.only(top: 104),
                    child: _Retry(label: widget.retry, onTap: _again),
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

class _Retry extends StatelessWidget {
  const _Retry({required this.label, required this.onTap});

  final String label;
  final VoidCallback onTap;

  @override
  Widget build(BuildContext context) => DecoratedBox(
    decoration: BoxDecoration(
      color: const Color(0xFF1D1D1B),
      borderRadius: BorderRadius.circular(22),
    ),
    child: Tappable(
      label: label,
      sortKey: const OrdinalSortKey(3),
      radius: 22,
      onTap: onTap,
      child: Padding(
        padding: const EdgeInsets.symmetric(horizontal: 20),
        child: ConstrainedBox(
          constraints: const BoxConstraints(minHeight: 44),
          child: Center(
            widthFactor: 1,
            heightFactor: 1,
            child: ExcludeSemantics(
              child: Text(
                label,
                style: const TextStyle(color: Color(0xFFFDFCF8), fontSize: 15),
              ),
            ),
          ),
        ),
      ),
    ),
  );
}

/// The number of the page shows until an image arrives, and the smallest image
/// shows while the good one arrives, so the page is never
/// empty.
class _Picture extends StatefulWidget {
  const _Picture({
    super.key,
    required this.number,
    required this.images,
    required this.best,
    required this.width,
    required this.image,
    required this.onError,
    required this.onFailed,
  });

  final int number;

  /// From the smallest to the largest.
  final List<BookImage> images;

  /// The sharpest one, while the page is enlarged.
  final BookImage? best;
  final double width;
  final ImageProvider Function(String src) image;
  final void Function(Object error) onError;

  /// The image for this size did not arrive, or another one is on its way.
  /// Called after the frame.
  final void Function(bool failed) onFailed;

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
    _tell(false);
  }

  void _tell(bool failed) => WidgetsBinding.instance.addPostFrameCallback((_) {
    if (mounted) widget.onFailed(failed);
  });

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
          if (_failed.add(size)) {
            // Out of the cache, or trying again would find the same failure.
            widget.image(widget.images[size].src).evict();
            if (size == _size) {
              widget.onError(error);
              _tell(true);
            }
          }
          return failed;
        },
      );

  @override
  Widget build(BuildContext context) {
    _choose();
    final number = ExcludeSemantics(
      child: Center(
        child: Text(
          '${widget.number}',
          style: const TextStyle(color: Color(0xFF6B6B66), fontSize: 28),
        ),
      ),
    );
    final small = _size == 0
        ? number
        : _show(
            0,
            failed: number,
            frame: (_, child, frame, _) => frame == null ? number : child,
          );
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
