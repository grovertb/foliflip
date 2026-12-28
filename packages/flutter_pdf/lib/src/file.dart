import 'dart:async';
import 'dart:math' as math;
import 'dart:ui' as ui;

import 'package:flutter/foundation.dart';
import 'package:flutter/services.dart';
import 'package:flutter/widgets.dart';

import 'errors.dart';
import 'links.dart';
import 'page.dart';

const channel = MethodChannel('foliflip_pdf');

/// The pictures go apart, as they are: the other channel would copy them more
/// times.
const pictures = 'foliflip_pdf/draw';

// Within it are the 2160 pixels of an enlarged page, except in a very long one.
// They are 40 MB.
const _maxArea = 10000000;

// Some phones cannot show a larger side.
const _maxSide = 4096;

/// Frees a file, also one that is still opening. The part of the system deletes
/// it if it was a temporary one.
Future<void> closeFile(int id) async {
  try {
    await channel.invokeMethod<void>('close', {'id': id});
  } catch (_) {
    // It is out of reach anyway.
  }
}

/// Something that a page asked of its file.
class Job {
  Job(this.run, {this.later = false});

  /// It never fails.
  final Future<void> Function() run;

  /// Waits for all the pictures.
  final bool later;
}

/// An open PDF, for the options of a `FlipBook` with the same names.
class PdfFile {
  /// The way to get one is `openPdf`.
  @internal
  PdfFile({
    required this.id,
    required this.pageCount,
    required this.pageAspectRatio,
    required this.links,
    required this.onLinkTap,
  });

  @internal
  final int id;
  @internal
  final bool links;
  @internal
  final void Function(PdfLinkTap tap)? onLinkTap;

  /// How many pages it has.
  final int pageCount;

  /// Width divided by height of the first page. Pages with others are centered
  /// in the sheet.
  final double pageAspectRatio;

  /// Draws a page. Its links to other pages turn the `controller` of the
  /// `FlipBook`: without one, they are left out.
  Widget renderPage(BuildContext context, int pageIndex) =>
      PdfPage(key: ObjectKey(this), file: this, index: pageIndex);

  /// Draws the enlarged page larger. It is shown by [renderPage], under the
  /// links.
  Widget renderZoom(BuildContext context, int pageIndex) =>
      PdfZoom(key: ObjectKey(this), file: this, index: pageIndex);

  Future<void>? _closing;

  /// Frees the memory of the file, and deletes it if it was a temporary one.
  /// Call it when its `FlipBook` is gone or has another file.
  Future<void> close() {
    _jobs.clear();
    return _closing ??= closeFile(id);
  }

  /// The enlarged page, and its picture.
  @internal
  final sharp = ValueNotifier<(int, ui.Image)?>(null);

  // The reader of the system opens one page at a time. The order is decided
  // here, where it is known which pages are seen.
  final _jobs = <Job>[];
  bool _busy = false;

  /// Asks for something. With [first] it goes before the rest, as what the
  /// reader is looking at.
  @internal
  void ask(Job job, {bool first = false}) {
    if (_closing != null) return;
    _jobs.insert(first ? 0 : _jobs.length, job);
    if (!_busy) unawaited(_work());
  }

  /// Nobody waits for it any more.
  @internal
  void leave(Job? job) => _jobs.remove(job);

  @internal
  void hurry(Job job) {
    if (_jobs.remove(job)) _jobs.insert(0, job);
  }

  Future<void> _work() async {
    _busy = true;
    // When every page of this frame has asked.
    await null;
    while (_jobs.isNotEmpty) {
      final next = _jobs.indexWhere((job) => !job.later);
      await _jobs.removeAt(math.max(0, next)).run();
    }
    _busy = false;
  }

  /// Draws a page that fits in a box of pixels. Null if the file was closed.
  @internal
  Future<ui.Image?> draw(int index, Size box) async {
    final reply = await ServicesBinding.instance.defaultBinaryMessenger.send(
      pictures,
      Int32List.fromList([
        id,
        index,
        box.width.ceil(),
        box.height.ceil(),
        _maxArea,
        _maxSide,
      ]).buffer.asByteData(),
    );
    if (reply == null || _closing != null) return null;
    // Its width and its height go before the pixels. Without a width, the rest
    // is what went wrong.
    final width = reply.getInt32(0, Endian.host);
    final height = reply.getInt32(4, Endian.host);
    final rest = Uint8List.sublistView(reply, 8);
    if (width == 0) {
      throw PdfError(PdfErrorReason.unknown, cause: String.fromCharCodes(rest));
    }
    final buffer = await ui.ImmutableBuffer.fromUint8List(rest);
    final picture = ui.ImageDescriptor.raw(
      buffer,
      width: width,
      height: height,
      pixelFormat: ui.PixelFormat.rgba8888,
    );
    try {
      final codec = await picture.instantiateCodec();
      try {
        return (await codec.getNextFrame()).image;
      } finally {
        codec.dispose();
      }
    } finally {
      picture.dispose();
      buffer.dispose();
    }
  }

  /// The words of a page, for screen readers, and its links. Empty where the
  /// system does not give them.
  @internal
  Future<(String, List<PdfLink>)> read(int index) async {
    try {
      final found = await channel.invokeMapMethod<String, Object?>('read', {
        'id': id,
        'page': index,
        'links': links,
      });
      return (
        (found?['words'] as String? ?? '').replaceAll('\r', '').trim(),
        usefulLinks(found?['links'] as List<Object?>? ?? const [], pageCount),
      );
    } on PlatformException {
      // The page is there, and it can be read without them.
      return ('', const <PdfLink>[]);
    }
  }
}
