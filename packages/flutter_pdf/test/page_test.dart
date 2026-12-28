import 'dart:async';

import 'package:flutter/services.dart';
import 'package:flutter/widgets.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:foliflip/foliflip.dart';
import 'package:foliflip_pdf/foliflip_pdf.dart';

import 'support.dart';

Map<String, Object?> link(Object to, List<double> bounds, [String? words]) => {
  'to': to,
  'bounds': bounds,
  'words': words,
};

void main() {
  late FakeSystem system;
  late FlipBookController viewer;
  final errors = <FlipBookError>[];
  setUp(() {
    system = FakeSystem();
    viewer = FlipBookController();
    addTearDown(viewer.dispose);
    errors.clear();
  });

  List<int> pages() => [for (final d in system.drawn) d.page];

  /// The files are opened out of the time of the test.
  Future<PdfFile> open(
    WidgetTester t, {
    bool links = true,
    void Function(PdfLinkTap)? onLinkTap,
  }) async => (await t.runAsync(
    () => openPdf('/a.pdf', links: links, onLinkTap: onLinkTap),
  ))!;

  testWidgets('draws the pages for the screen, the open one first', (t) async {
    system.wait = Completer();
    await show(t, await open(t), controller: viewer, initialPageIndex: 4);
    await until(t, () => system.drawn.isNotEmpty);
    expect(find.text('5'), findsOneWidget);
    expect(find.text('Try again'), findsNothing);
    // The test screen has 3 pixels for each point, and only 2.4 count.
    final (id: _, :page, :width, :height) = system.drawn.single;
    expect((page, width, height), (4, 1440, (600 / 600 * 840 * 2.4).ceil()));
    system.wait!.complete();
    await until(t, () => shown(t) == 3);
    expect(find.text('5'), findsNothing);
    expect(pages(), unorderedEquals([3, 4, 5]));
  });

  testWidgets('pages that left are not drawn', (t) async {
    final wait = system.wait = Completer();
    await show(t, await open(t), controller: viewer);
    await until(t, () => system.drawn.isNotEmpty);
    for (final page in [2, 4, 6, 8]) {
      viewer.goTo(page, animate: false);
      await t.pump();
    }
    system.wait = null;
    wait.complete();
    await until(t, () => shown(t) == 3);
    // The one that was being drawn, and the ones that are here now.
    expect(pages().take(2), [0, 8]);
    expect(pages().skip(2), unorderedEquals([7, 9]));
    expect(t.takeException(), isNull);
  });

  testWidgets('a page that fails can be tried again', (t) async {
    system.bad.addAll([0, 1]);
    await show(t, await open(t), controller: viewer, onError: errors.add);
    await until(t, () => errors.length == 2);
    expect(errors.map((e) => e.pageIndex), unorderedEquals([0, 1]));
    expect('${errors.first.error}', contains('bad'));
    expect(find.text('1'), findsOneWidget);
    system.wait = Completer();
    await t.tap(find.text('Try again').hitTestable());
    await t.pump();
    expect(find.text('Try again').hitTestable(), findsNothing);
    system.wait!.complete();
    await until(t, () => errors.length == 3);
    system.bad.clear();
    await t.tap(find.text('Try again').hitTestable());
    await until(t, () => shown(t) == 1);
    // The other one tries by itself when the reader gets to it.
    viewer.goTo(1, animate: false);
    await until(t, () => shown(t) == 3);
    expect(errors, hasLength(3));
  });

  testWidgets('an enlarged page is drawn larger, and let go', (t) async {
    await show(t, await open(t), controller: viewer);
    await until(t, () => shown(t) == 2);
    final before = system.drawn.length;
    final normal = t.widget<RawImage>(pictureFinder.last).image;
    await t.tap(find.bySemanticsLabel('Zoom in'));
    await t.pumpAndSettle();
    await until(t, () => system.drawn.length > before);
    expect(system.drawn.last.page, 0);
    expect(system.drawn.last.width, 2160);
    await until(
      t,
      () => t.widget<RawImage>(pictureFinder.last).image != normal,
    );
    final sharp = t.widget<RawImage>(pictureFinder.last).image!;
    await t.tap(find.bySemanticsLabel('Zoom out'));
    await t.pumpAndSettle();
    expect(t.widget<RawImage>(pictureFinder.last).image, normal);
    expect(sharp.debugDisposed, isTrue);
    expect(normal!.debugDisposed, isFalse);
    expect(system.drawn, hasLength(before + 1));
  });

  testWidgets('a larger screen asks for a larger picture', (t) async {
    await show(t, await open(t));
    await until(t, () => shown(t) == 2);
    final before = system.drawn.length;
    await t.binding.setSurfaceSize(const Size(1048, 1600));
    await t.pump();
    expect(shown(t), 2, reason: 'the old ones stay meanwhile');
    await until(t, () => system.drawn.length == before + 2);
    expect(system.drawn.last.width, 2400);
    await t.binding.setSurfaceSize(const Size(648, 1000));
    await t.pumpAndSettle();
    expect(system.drawn, hasLength(before + 2));
  });

  group('links', () {
    final taps = <(String, int)>[];
    setUp(() {
      taps.clear();
      system.content = (page) => page != 0
          ? null
          : {
              'words': 'The index\r\nRice',
              'links': [
                link(3, [0.1, 0.1, 0.5, 0.2], ' Rice '),
                link('https://shop.test/', [0.1, 0.3, 0.5, 0.4]),
                link('ftp://shop.test/', [0.1, 0.5, 0.5, 0.6]),
                link('www.shop.test/x', [0.1, 0.7, 0.5, 0.8]),
              ],
            };
    });

    testWidgets('turn to their page, or tell the app', (t) async {
      final semantics = t.ensureSemantics();
      final pdf = await open(
        t,
        onLinkTap: (tap) => taps.add((tap.href, tap.pageIndex)),
      );
      await show(t, pdf, controller: viewer);
      await until(t, () => find.bySemanticsLabel('Rice').evaluate().isNotEmpty);
      expect(find.bySemanticsLabel('The index\nRice'), findsOneWidget);
      expect(find.bySemanticsLabel('ftp://shop.test/'), findsNothing);
      await t.tap(find.bySemanticsLabel('https://shop.test/'));
      expect(taps, [('https://shop.test/', 0)]);
      await t.tap(find.bySemanticsLabel('http://www.shop.test/x'));
      expect(taps.last, ('http://www.shop.test/x', 0));
      await t.tap(find.bySemanticsLabel('Rice'));
      await t.pumpAndSettle();
      expect(viewer.pageIndex, 3);
      expect(taps, hasLength(2));
      semantics.dispose();
    });

    testWidgets('work with the keyboard', (t) async {
      final pdf = await open(
        t,
        onLinkTap: (tap) => taps.add((tap.href, tap.pageIndex)),
      );
      await show(t, pdf, controller: viewer);
      await until(t, () => find.bySemanticsLabel('Rice').evaluate().isNotEmpty);
      // The book, and its two links.
      for (var i = 0; i < 3; i++) {
        await t.sendKeyEvent(LogicalKeyboardKey.tab);
      }
      await t.pump();
      await t.sendKeyEvent(LogicalKeyboardKey.enter);
      expect(taps, hasLength(1));
    });

    testWidgets('that nobody could follow are left out', (t) async {
      await show(t, await open(t));
      await until(
        t,
        () => find.bySemanticsLabel('The index\nRice').evaluate().isNotEmpty,
      );
      expect(find.bySemanticsLabel('Rice'), findsNothing);
      expect(find.bySemanticsLabel('https://shop.test/'), findsNothing);
    });
  });

  testWidgets('closed while it draws, nothing else is asked', (t) async {
    final wait = system.wait = Completer();
    final pdf = await open(t);
    await show(t, pdf, controller: viewer, onError: errors.add);
    await until(t, () => system.drawn.isNotEmpty);
    unawaited(pdf.close());
    unawaited(pdf.close());
    viewer.goTo(5, animate: false);
    await t.pump();
    wait.complete();
    await t.pumpWidget(const SizedBox());
    await until(t, () => system.closed.isNotEmpty);
    expect(system.closed, hasLength(1));
    expect(system.drawn, hasLength(1));
    expect(errors, isEmpty);
    expect(t.takeException(), isNull);
  });

  testWidgets('another file takes the place of the first one', (t) async {
    final [first, second] = [await open(t), await open(t)];
    await show(t, first);
    await until(t, () => shown(t) == 2);
    system.drawn.clear();
    await show(t, second);
    expect(shown(t), 0);
    await until(t, () => shown(t) == 2);
    expect({for (final d in system.drawn) d.id}, hasLength(1));
  });
}
