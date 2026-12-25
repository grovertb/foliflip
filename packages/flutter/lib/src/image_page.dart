import 'dart:math' as math;

import 'package:flutter/widgets.dart';

import 'book.dart';
import 'tappable.dart';

/// A page of a book made of images.
class ImagePage extends StatelessWidget {
  const ImagePage({
    super.key,
    required this.page,
    required this.sheetRatio,
    required this.image,
    required this.onError,
    required this.onHotspot,
  });

  final BookPage page;

  /// Width divided by height of the sheet: the one of the first page.
  final double sheetRatio;
  final ImageProvider Function(String src) image;
  final void Function(Object error) onError;
  final void Function(Hotspot hotspot) onHotspot;

  @override
  Widget build(BuildContext context) {
    final ratio = page.width / page.height;
    final images = [...page.images.where((i) => !i.zoom)]
      ..sort((a, b) => a.width - b.width);
    // A page with other proportions is centered, not stretched. Hotspots
    // follow the image.
    return Center(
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
                  image: true,
                  label: page.alt,
                  child: _Picture(
                    images: images,
                    width: box.maxWidth,
                    image: image,
                    onError: onError,
                  ),
                ),
              if (page.text case final text?)
                IgnorePointer(
                  child: Semantics(
                    container: true,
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
                    link: spot.href != null && !spot.href!.startsWith('#'),
                    onTap: () => onHotspot(spot),
                  ),
                ),
            ],
          ),
        ),
      ),
    );
  }
}

/// The smallest image shows while the good one arrives, so the page is never
/// empty.
class _Picture extends StatefulWidget {
  const _Picture({
    required this.images,
    required this.width,
    required this.image,
    required this.onError,
  });

  /// From the smallest to the largest.
  final List<BookImage> images;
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
    return _show(
      _size,
      failed: small,
      frame: (_, child, frame, _) {
        _ready = _ready || frame != null;
        return _ready ? child : small;
      },
    );
  }
}
