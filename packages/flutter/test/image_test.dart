// isSemantics, which replaces containsSemantics, is not in Flutter 3.38.
// ignore_for_file: deprecated_member_use
import 'dart:async';
import 'dart:convert';
import 'dart:io';
import 'dart:ui' as ui;

import 'package:flutter/semantics.dart';
import 'package:flutter/services.dart';
import 'package:flutter/widgets.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:foliflip/foliflip.dart';

import 'support.dart';

void main() {
  late Map<String, Completer<ImageInfo>> asked;
  late List<HotspotTap> taps;
  late List<FlipBookError> errors;
  late ui.Image picture;
  final example =
      jsonDecode(File('../../schema/example.json').readAsStringSync())
          as Map<String, dynamic>;

  setUpAll(() async => picture = await createTestImage(width: 4, height: 4));
  setUp(() {
    asked = {};
    taps = [];
    errors = [];
    imageCache.clear();
    imageCache.clearLiveImages();
  });

  FlipBook viewer(
    Object book, {
    FlipBookController? controller,
    String baseUrl = 'https://example.com/catalogue/book.json',
  }) => FlipBook(
    book: book,
    controller: controller,
    baseUrl: baseUrl,
    imageProvider: (url) => FakeImage(url, asked),
    onHotspotTap: taps.add,
    onError: errors.add,
  );

  String at(String name) => 'https://example.com/catalogue/$name';

  testWidgets('shows the small image first, and asks for the size it needs', (
    t,
  ) async {
    t.view.devicePixelRatio = 1.5;
    addTearDown(t.view.reset);
    await open(t, viewer(example));
    // 552 points at 1.5 are 828 pixels. The one for zoom is never used.
    expect(asked.keys, containsAll([at('p1-320.webp'), at('p1-1080.webp')]));
    expect(asked.keys.where((u) => u.contains('p1-')), hasLength(2));
    int shown() => t
        .widgetList<RawImage>(find.byType(RawImage))
        .where((w) => w.image != null)
        .length;
    expect(shown(), 0);
    asked[at('p1-320.webp')]!.complete(ImageInfo(image: picture.clone()));
    await t.pump();
    expect(shown(), 1);
    asked[at('p1-1080.webp')]!.complete(ImageInfo(image: picture.clone()));
    await t.pump();
    expect(shown(), 1, reason: 'the large one replaces the small one');
    // Larger, it asks for another.
    await t.binding.setSurfaceSize(const Size(1000, 1700));
    await t.pump();
    expect(asked.keys, contains(at('p1-1600.webp')));
  });

  testWidgets('says which image failed, once', (t) async {
    await open(t, viewer(example));
    // The test screen has 3 pixels per point, and only 2.4 count.
    asked[at('p1-1600.webp')]!.completeError(StateError('404'));
    await t.pumpAndSettle();
    await t.pumpAndSettle();
    expect(errors, hasLength(1));
    expect(errors.single.pageIndex, 0);
    expect(errors.single.error, isStateError);
    expect(t.takeException(), isNull);
  });

  group('with a bad network', () {
    final again = find.text('Try again');
    void fail(String name) =>
        asked.remove(at(name))!.completeError(StateError('offline'));
    void arrive(String name) =>
        asked[at(name)]!.complete(ImageInfo(image: picture.clone()));

    testWidgets('a page shows its number until an image arrives', (t) async {
      await open(t, viewer(example));
      expect(find.text('1'), findsOneWidget);
      expect(again, findsNothing);
      arrive('p1-320.webp');
      await t.pump();
      expect(find.text('1'), findsNothing);
    });

    testWidgets('a button tries again, over the hotspots', (t) async {
      final semantics = t.ensureSemantics();
      await open(t, viewer(example));
      fail('p1-320.webp');
      await t.pumpAndSettle();
      expect(again, findsNothing, reason: 'the good one may still come');
      fail('p1-1600.webp');
      await t.pumpAndSettle();
      expect(find.text('1'), findsOneWidget);
      expect(
        find.semantics.byLabel('Try again'),
        containsSemantics(isButton: true, hasTapAction: true),
      );
      final sent = <Object?>[];
      t.binding.defaultBinaryMessenger.setMockDecodedMessageHandler<Object?>(
        SystemChannels.accessibility,
        (message) async => sent.add(message),
      );
      await t.tap(again);
      await t.pumpAndSettle();
      expect(again, findsNothing);
      // The button goes away, and a screen reader would lose its place.
      final page = find.semantics.byLabel('Page 1 of 3').evaluate().single;
      expect(sent, [
        {'type': 'focus', 'nodeId': page.id, 'data': <String, dynamic>{}},
      ]);
      t.binding.defaultBinaryMessenger.setMockDecodedMessageHandler<Object?>(
        SystemChannels.accessibility,
        null,
      );
      fail('p1-1600.webp');
      await t.pumpAndSettle();
      expect(errors, hasLength(2));
      await t.tap(again);
      await t.pumpAndSettle();
      arrive('p1-1600.webp');
      await t.pumpAndSettle();
      expect(again, findsNothing);
      expect(find.text('1'), findsNothing);
      expect(taps, isEmpty);
      expect(t.takeException(), isNull);
      semantics.dispose();
    });

    testWidgets('a page that failed before tries again when it opens', (
      t,
    ) async {
      final controller = FlipBookController();
      addTearDown(controller.dispose);
      await open(t, viewer(example, controller: controller));
      controller.goTo(1, animate: false);
      await t.pumpAndSettle();
      final next = asked.keys.where((k) => k.contains('p3-')).toList();
      expect(next, isNotEmpty);
      for (final url in next) {
        asked.remove(url)!.completeError(StateError('offline'));
      }
      await t.pumpAndSettle();
      expect(errors.single.pageIndex, 2);
      controller.next();
      await t.pumpAndSettle();
      expect(again, findsNothing);
      expect(asked.keys, containsAll(next));
    });
  });

  testWidgets('another book while it is open, also in the middle of a turn', (
    t,
  ) async {
    final controller = FlipBookController();
    addTearDown(controller.dispose);
    await open(t, viewer(example, controller: controller));
    controller.goTo(2);
    await t.pump();
    await t.pump(const Duration(milliseconds: 200));
    final page = (example['pages'] as List)[2] as Map<String, dynamic>;
    final short = {
      ...example,
      'title': 'Short',
      'pages': [
        for (final id in ['a', 'b'])
          {...page, 'id': id, 'hotspots': <Object>[]},
      ],
    };
    await open(t, viewer(short, controller: controller));
    await t.pumpAndSettle();
    expect(find.text('Page 2 of 2'), findsOneWidget);
    await open(t, viewer(example, controller: controller));
    await t.pumpAndSettle();
    expect(find.text('Page 2 of 3'), findsOneWidget);
    expect(t.takeException(), isNull);
  });

  testWidgets('another address starts the images again', (t) async {
    await open(t, viewer(example));
    asked[at('p1-1600.webp')]!.completeError(StateError('404'));
    await t.pumpAndSettle();
    await open(t, viewer(example, baseUrl: 'https://example.org/book.json'));
    asked['https://example.org/p1-1600.webp']!.completeError(StateError('404'));
    await t.pumpAndSettle();
    expect(errors, hasLength(2));
  });

  testWidgets('any language that the book accepts can be shown', (t) async {
    await open(t, viewer({...example, 'lang': '-'}));
    expect(find.text('Page 1 of 3'), findsOneWidget);
  });

  testWidgets('hotspots answer at rest, and links go where they say', (
    t,
  ) async {
    final semantics = t.ensureSemantics();
    final controller = FlipBookController();
    addTearDown(controller.dispose);
    final r = await open(t, viewer(example, controller: controller));
    final jump = find.bySemanticsLabel('Ir a Herramientas');
    expect(find.semantics.byLabel('Catálogo de ejemplo'), findsOne);
    expect(
      find.semantics.byLabel('Ir a Herramientas'),
      containsSemantics(isButton: true, hasTapAction: true),
    );
    // A drag that starts on it turns the page instead.
    await drag(t, t.getCenter(jump), Offset(-r.width * 0.4, 0));
    expect(controller.pageIndex, 1);
    expect(taps, isEmpty);
    controller.prev();
    await t.pumpAndSettle();

    await t.tap(jump);
    expect(taps.single.href, isNull);
    expect(taps.single.pageIndex, 0);
    await t.pump(const Duration(milliseconds: 100));
    final data = find.bySemanticsLabel('Taladro percutor 650 W, S/ 189');
    final spot = r.topLeft + Offset(r.width * 0.25, r.height * 0.3);
    await t.pumpAndSettle();
    expect(controller.pageIndex, 2);

    await t.tapAt(spot);
    expect(t.getRect(data).contains(spot), isTrue);
    expect(taps.last.hotspot.data, {'productId': '1016'});
    expect(taps.last.href, isNull);
    await t.tap(find.bySemanticsLabel('Llamar para hacer un pedido'));
    expect(taps.last.href, 'tel:+5110000000');
    expect(
      find.semantics.byLabel('Taladro inalámbrico 12 V, S/ 249'),
      containsSemantics(isLink: true),
    );

    // In the air they do not answer.
    controller.goTo(0);
    await t.pump();
    await t.pump(const Duration(milliseconds: 50));
    final before = taps.length;
    await t.tapAt(spot);
    await t.pumpAndSettle();
    expect(taps, hasLength(before));
    semantics.dispose();
  });

  testWidgets('a page is read in order, in the language of the book', (
    t,
  ) async {
    final semantics = t.ensureSemantics();
    final controller = FlipBookController();
    addTearDown(controller.dispose);
    await open(t, viewer(example, controller: controller));
    controller.goTo(2, animate: false);
    await t.pump();
    final nodes = t.semantics
        .simulatedAccessibilityTraversal(
          startNode: find.semantics.byLabel('Catálogo de ejemplo'),
          endNode: find.semantics.byLabel('Previous page'),
        )
        .toList();
    expect(nodes.map((n) => n.label), [
      'Catálogo de ejemplo',
      'Page 3 of 3',
      'Herramientas eléctricas: dos taladros',
      startsWith('Herramientas eléctricas. Taladro'),
      'Taladro percutor 650 W, S/ 189',
      'Taladro inalámbrico 12 V, S/ 249',
      'Llamar para hacer un pedido',
      'Zoom out',
      'Previous page',
    ]);
    // The other texts are in the language of the app.
    const book = Locale('es', 'PE');
    expect(
      [for (final n in nodes) n.getSemanticsData().locale == book],
      [false, false, true, true, true, true, true, false, false],
    );
    expect(
      nodes.first.attributedLabel.attributes.single,
      isA<LocaleStringAttribute>().having((a) => a.locale, 'locale', book),
    );
    semantics.dispose();
  });

  testWidgets('a hotspot opens with the keyboard', (t) async {
    final controller = FlipBookController();
    addTearDown(controller.dispose);
    await open(t, viewer(example, controller: controller));
    // The book, and then its first hotspot.
    await t.sendKeyEvent(LogicalKeyboardKey.tab);
    await t.sendKeyEvent(LogicalKeyboardKey.tab);
    await t.pump();
    await t.sendKeyEvent(LogicalKeyboardKey.enter);
    await t.pumpAndSettle();
    expect(taps, hasLength(1));
    expect(controller.pageIndex, 2);
    // Its page is gone, and the arrows still work.
    await t.sendKeyEvent(LogicalKeyboardKey.arrowLeft);
    await t.pumpAndSettle();
    expect(controller.pageIndex, 1);
  });

  testWidgets('a page with other proportions is centered', (t) async {
    final book = jsonDecode(jsonEncode(example)) as Map<String, dynamic>;
    final pages = (book['pages'] as List).cast<Map<String, dynamic>>();
    pages[2]['width'] = 3200;
    final controller = FlipBookController();
    addTearDown(controller.dispose);
    final r = await open(t, viewer(book, controller: controller));
    controller.goTo(2, animate: false);
    await t.pumpAndSettle();
    final spot = t.getRect(
      find.bySemanticsLabel('Taladro percutor 650 W, S/ 189'),
    );
    expect(spot.top, closeTo(r.top + r.height * (0.25 + 0.2 / 2), 1));
    expect(spot.height, closeTo(r.height * 0.25 / 2, 1));
  });

  testWidgets('takes what parseBook returns, without reading it again', (
    t,
  ) async {
    final book = parseBook(example);
    await open(t, viewer(book));
    expect(asked.keys, contains(at('p1-320.webp')));
    expect(find.bySemanticsLabel(book.title), findsOneWidget);
    // The same page after a change from the JSON to the checked book.
    await open(t, viewer(example));
    await open(t, viewer(book));
    expect(t.takeException(), isNull);
  });

  testWidgets('the text of the file is not a book', (t) async {
    await t.pumpWidget(viewer(jsonEncode(example)));
    expect(
      t.takeException(),
      isA<BookError>().having((e) => e.path, 'path', ''),
    );
  });

  testWidgets('a bad book throws where it is built', (t) async {
    await t.pumpWidget(viewer({...example, 'title': ''}));
    expect(
      t.takeException(),
      isA<BookError>().having((e) => e.path, 'path', 'title'),
    );
  });
}
