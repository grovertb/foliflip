import 'dart:async';
import 'dart:io';
import 'dart:typed_data';

import 'package:flutter/services.dart';
import 'package:flutter/widgets.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:foliflip/foliflip.dart';
import 'package:foliflip_pdf/src/file.dart';

typedef Drawing = ({int id, int page, int width, int height});

/// The part of the system: what was asked, and answers of the test.
class FakeSystem {
  FakeSystem() {
    _messenger
      ..setMockMethodCallHandler(channel, _call)
      ..setMockMessageHandler(pictures, _draw);
    addTearDown(() {
      _messenger
        ..setMockMethodCallHandler(channel, null)
        ..setMockMessageHandler(pictures, null);
    });
  }

  final _messenger =
      TestDefaultBinaryMessengerBinding.instance.defaultBinaryMessenger;

  int pageCount = 10;

  /// The reason why the next files do not open.
  String? problem;
  final temporary = <int, String?>{};
  final opened = <Map<Object?, Object?>>[];
  final closed = <int>[];
  final drawn = <Drawing>[];

  /// Pages that fail.
  final bad = <int>{};

  /// While it is there, the drawings wait for it.
  Completer<void>? wait;
  Map<String, Object?>? Function(int page) content = (_) => null;

  Future<Object?> _call(MethodCall call) async {
    final ask = call.arguments as Map<Object?, Object?>;
    switch (call.method) {
      case 'start':
        temporary[ask['id']! as int] = ask['temporary'] as String?;
      case 'open':
        opened.add(ask);
        if (problem case final code?) throw PlatformException(code: code);
        return {'pageCount': pageCount, 'width': 600, 'height': 840};
      case 'read':
        return content(ask['page']! as int);
      case 'close':
        final id = ask['id']! as int;
        closed.add(id);
        if (temporary.remove(id) case final path?) {
          final file = File(path);
          if (file.existsSync()) file.deleteSync();
        }
    }
    return null;
  }

  Future<ByteData?> _draw(ByteData? message) async {
    final [id, page, width, height, _, _] = message!.buffer.asInt32List(
      message.offsetInBytes,
      6,
    );
    drawn.add((id: id, page: page, width: width, height: height));
    await wait?.future;
    if (bad.contains(page)) {
      final reply = Uint8List.fromList([
        ...List.filled(8, 0),
        ...'bad'.codeUnits,
      ]);
      return reply.buffer.asByteData();
    }
    // A small picture with the same proportions.
    final size = Int32List.fromList([10, 14, ...List.filled(140, -1)]);
    return size.buffer.asByteData();
  }
}

/// A picture is ready out of the time of the test.
Future<void> until(WidgetTester t, bool Function() done) async {
  final watch = Stopwatch()..start();
  while (!done()) {
    if (watch.elapsed.inMinutes > 0) fail('it did not come in a minute');
    await t.runAsync(() => Future<void>.delayed(Duration.zero));
    await t.pump();
  }
}

final Finder pictureFinder = find.byType(RawImage, skipOffstage: false);
int shown(WidgetTester t) => t.widgetList(pictureFinder).length;

Future<void> show(
  WidgetTester t,
  PdfFile pdf, {
  FlipBookController? controller,
  int initialPageIndex = 0,
  void Function(FlipBookError)? onError,
}) async {
  await t.binding.setSurfaceSize(const Size(648, 1000));
  addTearDown(() => t.binding.setSurfaceSize(null));
  await t.pumpWidget(
    WidgetsApp(
      color: const Color(0xFFFFFFFF),
      builder: (_, _) => FocusScope(
        autofocus: true,
        child: FlipBook(
          controller: controller,
          pageCount: pdf.pageCount,
          pageAspectRatio: pdf.pageAspectRatio,
          initialPageIndex: initialPageIndex,
          spread: FlipBookSpread.single,
          motion: FlipBookMotion.reduced,
          renderPage: pdf.renderPage,
          renderZoom: pdf.renderZoom,
          onError: onError,
        ),
      ),
    ),
  );
}
