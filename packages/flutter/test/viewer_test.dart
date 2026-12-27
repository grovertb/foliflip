// isSemantics, which replaces containsSemantics, is not in Flutter 3.38.
// ignore_for_file: deprecated_member_use
import 'package:flutter/material.dart' show Material, MaterialApp, TextField;
import 'package:flutter/services.dart';
import 'package:flutter/widgets.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:foliflip/foliflip.dart';

import 'support.dart';

const wide = Size(1200, 800);

void main() {
  late FlipBookController controller;
  setUp(() => controller = FlipBookController());
  tearDown(() => controller.dispose());

  testWidgets('two pages: the cover alone, and the back is the next page', (
    t,
  ) async {
    final r = await open(
      t,
      pagesOf(8, controller: controller, spread: FlipBookSpread.auto),
      size: wide,
    );
    final v = viewerOf(t);
    expect(find.text('Page 1 of 8'), findsOneWidget);
    // Centered while it is alone.
    expect(t.getCenter(find.text('Tap 0: 0')).dx, closeTo(600, 1));
    final g = await t.startGesture(r.center + Offset(v.w / 2 - 20, 0));
    for (var i = 0; i < 8; i++) {
      await g.moveBy(Offset(-v.w / 5, 0));
      await t.pump(const Duration(milliseconds: 16));
    }
    await t.pump(const Duration(milliseconds: 300));
    expect(v.turn!.back, 1);
    expect(v.turn!.under, 2);
    // Its text is over the left half, turned with the sheet.
    expect(t.getCenter(find.text('Tap 1: 0')).dx, lessThan(600));
    await g.up();
    await t.pumpAndSettle();
    expect(find.text('Pages 2 and 3 of 8'), findsOneWidget);
    expect(controller.visiblePages, [1, 2]);
    expect(
      t.getCenter(find.text('Tap 1: 0').hitTestable()).dx,
      closeTo(600 - v.w / 2, 1),
    );
    controller.goTo(99);
    await t.pumpAndSettle();
    // The last one is alone, on the left.
    expect(find.text('Page 8 of 8'), findsOneWidget);
    expect(t.getCenter(find.text('Tap 7: 0')).dx, closeTo(600, 1));
  });

  testWidgets('two pages: a tremble does not turn, half of the way does', (
    t,
  ) async {
    final r = await open(
      t,
      pagesOf(8, spread: FlipBookSpread.double, initialPageIndex: 3),
      size: wide,
    );
    final v = viewerOf(t);
    expect(v.visiblePages, [3, 4]);
    final right = r.centerRight - const Offset(10, 0);
    await drag(t, right, Offset(-v.w * 0.5, 0));
    expect(v.visiblePages, [3, 4], reason: 'it did not cross the spine');
    await drag(t, r.center - const Offset(5, 0), Offset(-v.w * 0.12, 0));
    expect(v.visiblePages, [3, 4], reason: 'it moved less than 15 %');
    await drag(t, right, Offset(-v.w * 1.2, 0));
    expect(v.visiblePages, [5, 6]);
    await drag(t, r.bottomLeft + const Offset(9, -9), Offset(v.w * 1.2, -30));
    expect(v.visiblePages, [3, 4]);
    // Straight up from a corner lifts it, and it falls back.
    final g = await t.startGesture(r.bottomRight - const Offset(9, 9));
    await g.moveBy(const Offset(0, -30));
    await g.moveBy(const Offset(0, -30));
    await t.pump(const Duration(milliseconds: 100));
    expect(v.turn, isNotNull);
    await g.up();
    await t.pumpAndSettle();
    expect(v.visiblePages, [3, 4]);
  });

  testWidgets('two pages, right to left', (t) async {
    final r = await open(
      t,
      pagesOf(
        8,
        spread: FlipBookSpread.double,
        direction: TextDirection.rtl,
        initialPageIndex: 1,
      ),
      size: wide,
    );
    final v = viewerOf(t);
    expect(
      t.getCenter(find.text('Tap 1: 0').hitTestable()).dx,
      greaterThan(t.getCenter(find.text('Tap 2: 0').hitTestable()).dx),
    );
    await drag(t, r.centerLeft + const Offset(9, 0), Offset(v.w * 1.2, 0));
    expect(v.visiblePages, [3, 4]);
    await drag(t, r.centerRight - const Offset(9, 0), Offset(-v.w * 1.2, 0));
    expect(v.visiblePages, [1, 2]);
  });

  testWidgets('without cover, the first two are together', (t) async {
    await open(
      t,
      pagesOf(8, spread: FlipBookSpread.double, cover: false),
      size: wide,
    );
    expect(find.text('Pages 1 and 2 of 8'), findsOneWidget);
  });

  testWidgets('a new size keeps the page', (t) async {
    final changes = <PageChange>[];
    final book = pagesOf(
      20,
      controller: controller,
      spread: FlipBookSpread.auto,
      onPageChange: changes.add,
    );
    await open(t, book);
    controller.goTo(4);
    await t.pumpAndSettle();
    await t.binding.setSurfaceSize(wide);
    await t.pumpAndSettle();
    expect(controller.visiblePages, [3, 4]);
    expect(controller.pageIndex, 4);
    await t.binding.setSurfaceSize(const Size(600, 1000));
    await t.pumpAndSettle();
    expect(find.text('Page 5 of 20'), findsOneWidget);
    expect(changes.map((e) => e.visiblePages), [
      [4],
      [3, 4],
      [4],
    ]);
  });

  testWidgets('300 pages mount six at most, and keep what they had', (t) async {
    alive.clear();
    await open(
      t,
      pagesOf(300, controller: controller, spread: FlipBookSpread.double),
      size: wide,
    );
    var most = 0;
    Future<void> settle() async {
      do {
        await t.pump(const Duration(milliseconds: 60));
        if (alive.length > most) most = alive.length;
      } while (viewerOf(t).turn != null);
      await t.pump();
    }

    controller.goTo(150);
    await settle();
    await t.tap(find.text('Tap 150: 0').hitTestable());
    await t.pump();
    for (var i = 0; i < 6; i++) {
      controller.next();
      await settle();
      controller.prev();
      await settle();
    }
    expect(find.text('Tap 150: 1').hitTestable(), findsOneWidget);
    controller.goTo(299);
    await settle();
    expect(most, 6);
    expect(alive, {297, 298, 299});
  });

  testWidgets('dragging builds no page', (t) async {
    final r = await open(
      t,
      pagesOf(20, spread: FlipBookSpread.double, initialPageIndex: 5),
      size: wide,
    );
    final g = await t.startGesture(r.bottomRight - const Offset(10, 10));
    builds = 0;
    var arranged = 0;
    viewerOf(t).addListener(() => arranged++);
    for (var i = 0; i < 30; i++) {
      await g.moveBy(const Offset(-20, -2));
      await t.pump(const Duration(milliseconds: 16));
    }
    expect(arranged, greaterThan(20), reason: 'the sheet did move');
    expect(builds, 0);
    await g.up();
    await t.pumpAndSettle();
  });

  testWidgets('tells what happens, in order', (t) async {
    final log = <String>[];
    final r = await open(
      t,
      pagesOf(
        8,
        controller: controller,
        onTurnStart: (e) => log.add('start ${e.from} ${e.to}'),
        onTurnEnd: (e) => log.add('end ${e.pageIndex} ${e.completed}'),
        onPageChange: (e) => log.add('page ${e.pageIndex}'),
      ),
    );
    expect(log, isEmpty);
    controller.next();
    await t.pumpAndSettle();
    await drag(t, r.centerRight - const Offset(9, 0), const Offset(-60, 0));
    controller.goTo(5, animate: false);
    controller.goTo(5);
    await t.pumpAndSettle();
    expect(log, [
      'start 0 1',
      'end 1 true',
      'page 1',
      'start 1 2',
      'end 1 false',
      'page 5',
    ]);
  });

  testWidgets('without pages it is empty, and keeps the one asked for', (
    t,
  ) async {
    final semantics = t.ensureSemantics();
    // A label of the app that needs a number.
    FlipBook book(int count, {bool controls = true}) => FlipBook(
      controller: controller,
      pageCount: count,
      initialPageIndex: 2,
      controls: controls,
      labels: FlipBookLabels(pages: (n, total) => '${n[0]} / $total'),
      renderPage: (_, i) => LivePage(i),
    );
    for (final controls in [true, false]) {
      await open(t, book(0, controls: controls), size: wide);
      controller
        ..next()
        ..prev();
      await t.pumpAndSettle();
      expect(controller.visiblePages, isEmpty);
      expect(alive, isEmpty);
      expect(find.bySemanticsLabel('Next page'), findsNothing);
    }
    await open(t, book(8));
    await t.pumpAndSettle();
    expect(find.text('3 / 8'), findsOneWidget);
    await open(t, book(0));
    controller.goTo(5);
    await open(t, book(8));
    await t.pumpAndSettle();
    expect(find.text('6 / 8'), findsOneWidget);
    expect(t.takeException(), isNull);
    semantics.dispose();
  });

  testWidgets('one page stays, and two have a single sheet', (t) async {
    for (final (count, spread, cover, last) in [
      (1, FlipBookSpread.single, true, [0]),
      (1, FlipBookSpread.double, true, [0]),
      (1, FlipBookSpread.double, false, [0]),
      (2, FlipBookSpread.single, true, [1]),
      (2, FlipBookSpread.double, true, [1]),
      (2, FlipBookSpread.double, false, [0, 1]),
    ]) {
      await t.pumpWidget(const SizedBox());
      final r = await open(
        t,
        pagesOf(count, controller: controller, spread: spread, cover: cover),
        size: wide,
      );
      await swipe(t, r.center, -200);
      await t.pumpAndSettle();
      controller.next();
      await t.pumpAndSettle();
      expect(controller.visiblePages, last);
      expect(alive, hasLength(count));
      controller.goTo(0);
      await t.pumpAndSettle();
      expect(controller.pageIndex, 0);
    }
    expect(t.takeException(), isNull);
  });

  testWidgets('500 pages mount three, or six in pairs', (t) async {
    for (final (spread, most) in [
      (FlipBookSpread.single, 3),
      (FlipBookSpread.double, 6),
    ]) {
      await open(
        t,
        pagesOf(500, controller: controller, spread: spread),
        size: wide,
      );
      var top = 0;
      for (final page in [499, 0, 250, 251, 252, 253, 100, 101]) {
        controller.goTo(page);
        for (var i = 0; i < 6; i++) {
          await t.pump(const Duration(milliseconds: 60));
          top = alive.length > top ? alive.length : top;
        }
        await t.pumpAndSettle();
        top = alive.length > top ? alive.length : top;
        expect(controller.visiblePages, contains(page));
      }
      expect(top, most);
    }
  });

  testWidgets('the newest order wins', (t) async {
    late void Function(TurnEnd) end;
    await open(t, pagesOf(8, controller: controller, onTurnEnd: (e) => end(e)));
    var once = true;
    end = (_) {
      if (once) controller.goTo(7);
      once = false;
    };
    controller.next();
    await t.pump(const Duration(milliseconds: 100));
    controller.goTo(3);
    await t.pumpAndSettle();
    expect(controller.pageIndex, 3);
  });

  testWidgets('fewer pages, another direction and another controller', (
    t,
  ) async {
    await open(t, pagesOf(8, controller: controller, initialPageIndex: 7));
    final other = FlipBookController();
    addTearDown(other.dispose);
    await open(t, pagesOf(3, controller: other, direction: TextDirection.rtl));
    await t.pumpAndSettle();
    expect(find.text('Page 3 of 3'), findsOneWidget);
    controller.prev();
    await t.pumpAndSettle();
    expect(other.pageIndex, 2);
    other.prev();
    await t.pumpAndSettle();
    expect(other.pageIndex, 1);
    await open(t, pagesOf(0, controller: other));
    await t.pumpAndSettle();
    other.next();
    expect(t.takeException(), isNull);
  });

  testWidgets('the keyboard turns the pages', (t) async {
    await open(t, pagesOf(8, controller: controller));
    await t.sendKeyEvent(LogicalKeyboardKey.tab);
    await t.pump();
    Future<void> press(LogicalKeyboardKey key, int page) async {
      await t.sendKeyEvent(key);
      await t.pumpAndSettle();
      expect(controller.pageIndex, page, reason: key.debugName);
    }

    await press(LogicalKeyboardKey.arrowRight, 1);
    await press(LogicalKeyboardKey.pageDown, 2);
    await press(LogicalKeyboardKey.arrowLeft, 1);
    await press(LogicalKeyboardKey.end, 7);
    await press(LogicalKeyboardKey.pageUp, 6);
    await press(LogicalKeyboardKey.home, 0);
    await t.sendKeyDownEvent(LogicalKeyboardKey.shiftLeft);
    await press(LogicalKeyboardKey.arrowRight, 0);
    await t.sendKeyUpEvent(LogicalKeyboardKey.shiftLeft);
    // While the key is held, one page at a time.
    await t.sendKeyDownEvent(LogicalKeyboardKey.arrowRight);
    await t.pump(const Duration(milliseconds: 50));
    for (var i = 0; i < 5; i++) {
      await t.sendKeyRepeatEvent(LogicalKeyboardKey.arrowRight);
      await t.pump(const Duration(milliseconds: 30));
    }
    await t.sendKeyUpEvent(LogicalKeyboardKey.arrowRight);
    await t.pumpAndSettle();
    expect(controller.pageIndex, 1);
    await open(
      t,
      pagesOf(8, controller: controller, direction: TextDirection.rtl),
    );
    await press(LogicalKeyboardKey.arrowLeft, 2);
  });

  testWidgets('a text field keeps its keys, and gives the focus back', (
    t,
  ) async {
    await t.pumpWidget(
      MaterialApp(
        home: Material(
          child: pagesOf(
            4,
            controller: controller,
            renderPage: (_, i) =>
                i == 0 ? const Center(child: TextField()) : const Text('x'),
          ),
        ),
      ),
    );
    await t.tap(find.byType(TextField));
    await t.pump();
    await t.enterText(find.byType(TextField), 'abc');
    await t.sendKeyEvent(LogicalKeyboardKey.arrowLeft);
    await t.sendKeyEvent(LogicalKeyboardKey.home);
    await t.pumpAndSettle();
    expect(controller.pageIndex, 0);
    controller.next();
    await t.pumpAndSettle();
    await t.sendKeyEvent(LogicalKeyboardKey.arrowRight);
    await t.pumpAndSettle();
    expect(controller.pageIndex, 2, reason: 'the book has the focus now');
  });

  testWidgets('a screen reader gets only the open pages', (t) async {
    final semantics = t.ensureSemantics();
    await open(
      t,
      pagesOf(
        8,
        controller: controller,
        spread: FlipBookSpread.double,
        initialPageIndex: 1,
      ),
      size: wide,
    );
    expect(find.semantics.byLabel('Page 2 of 8'), findsOne);
    expect(find.semantics.byLabel('Page 3 of 8'), findsOne);
    expect(find.semantics.byLabel('Page 4 of 8'), findsNothing);
    expect(find.semantics.byLabel('Tap 3: 0'), findsNothing);
    final status = find.semantics.byValue('Pages 2 and 3 of 8');
    expect(
      status,
      containsSemantics(
        isSlider: true,
        hasIncreaseAction: true,
        hasDecreaseAction: true,
        increasedValue: 'Pages 4 and 5 of 8',
        decreasedValue: 'Page 1 of 8',
      ),
    );
    t.semantics.increase(status);
    await t.pumpAndSettle();
    expect(controller.visiblePages, [3, 4]);
    controller.goTo(7);
    await t.pumpAndSettle();
    expect(
      find.semantics.byLabel('Next page'),
      containsSemantics(
        isButton: true,
        hasEnabledState: true,
        isEnabled: false,
      ),
    );
    // Without buttons the page number is still there.
    await open(t, pagesOf(8, controller: controller, controls: false));
    await t.pump();
    expect(find.semantics.byLabel('Next page'), findsNothing);
    expect(find.semantics.byValue('Page 8 of 8'), findsOne);
    semantics.dispose();
  });

  for (final direction in TextDirection.values) {
    testWidgets('two pages are read one after the other, ${direction.name}', (
      t,
    ) async {
      final semantics = t.ensureSemantics();
      await open(
        t,
        pagesOf(
          8,
          controller: controller,
          spread: FlipBookSpread.double,
          direction: direction,
          initialPageIndex: 1,
          renderPage: (_, i) => Column(
            children: [for (final line in 'ab'.split('')) Text('$i$line')],
          ),
        ),
        size: wide,
      );
      final read = t.semantics
          .simulatedAccessibilityTraversal(
            startNode: find.semantics.byLabel('Page 2 of 8'),
            endNode: find.semantics.byLabel('2b'),
          )
          .map((n) => n.label);
      expect(read, ['Page 2 of 8', '1a', '1b', 'Page 3 of 8', '2a', '2b']);
      semantics.dispose();
    });
  }

  /// What changed for the screen reader: announced, or in a live region.
  List<String> spoken(WidgetTester t) => [
    for (final said in t.takeAnnouncements()) said.message,
    for (final node
        in find.semantics
            .byPredicate((n) => n.flagsCollection.isLiveRegion)
            .evaluate())
      node.label,
  ];

  for (final announces in [true, false]) {
    final how = announces ? 'an announcement' : 'a live region';
    testWidgets('a new page is told with $how', (t) async {
      t.platformDispatcher.accessibilityFeaturesTestValue =
          FakeAccessibilityFeatures(supportsAnnounce: announces);
      addTearDown(t.platformDispatcher.clearAccessibilityFeaturesTestValue);
      final semantics = t.ensureSemantics();
      await open(t, pagesOf(8, controller: controller));
      expect(spoken(t), isEmpty, reason: 'the first page is not news');
      controller.next();
      await t.pump(const Duration(milliseconds: 100));
      expect(spoken(t), isEmpty, reason: 'it has not landed');
      await t.pumpAndSettle();
      expect(spoken(t), ['Page 2 of 8']);
      final status = find.semantics.byValue('Page 2 of 8');
      expect(status, containsSemantics(label: '', isLiveRegion: false));
      // The screen reader already reads the new value here.
      t.semantics.increase(status);
      await t.pumpAndSettle();
      expect(controller.pageIndex, 2);
      expect(spoken(t), isEmpty);
      controller.prev();
      await t.pumpAndSettle();
      expect(spoken(t), ['Page 2 of 8']);
      // Without moving, there is nothing to say.
      controller.goTo(1);
      await t.pumpAndSettle();
      expect(spoken(t), announces ? isEmpty : ['Page 2 of 8']);
      // What was told does not stay as one more stop.
      await t.pump(const Duration(seconds: 1));
      expect(spoken(t), isEmpty);
      // Adjusted again before it lands, it goes further than what was read.
      t.semantics.increase(find.semantics.byValue('Page 2 of 8'));
      await t.pump(const Duration(milliseconds: 100));
      t.semantics.increase(find.semantics.byValue('Page 2 of 8'));
      await t.pumpAndSettle();
      expect(spoken(t), ['Page 4 of 8']);
      // A finger takes the sheet back, and later the page does come.
      t.semantics.increase(find.semantics.byValue('Page 4 of 8'));
      await t.pump(const Duration(milliseconds: 100));
      await t.dragFrom(const Offset(300, 300), const Offset(400, 0));
      await t.pumpAndSettle();
      await t.pump(const Duration(seconds: 1));
      expect(controller.pageIndex, 3);
      expect(spoken(t), isEmpty);
      controller.next();
      await t.pumpAndSettle();
      expect(spoken(t), ['Page 5 of 8']);
      semantics.dispose();
    });
  }

  testWidgets('a finger finds the page number, as tall as the buttons', (
    t,
  ) async {
    final semantics = t.ensureSemantics();
    await open(t, pagesOf(8, controller: controller));
    controller.next();
    await t.pumpAndSettle();
    final number = find.semantics.byValue('Page 2 of 8').evaluate().single;
    // 11 letters of 14: as wide as its text.
    expect(number.rect.size, const Size(154, 44));
    semantics.dispose();
  });

  testWidgets('from right to left the buttons are read in that order', (
    t,
  ) async {
    final semantics = t.ensureSemantics();
    await open(t, pagesOf(8, direction: TextDirection.rtl));
    expect(
      t.semantics
          .simulatedAccessibilityTraversal(
            startNode: find.semantics.byLabel('Zoom out'),
          )
          .map((n) => n.label + n.value),
      ['Zoom out', 'Previous page', 'Page 1 of 8', 'Next page', 'Zoom in'],
    );
    semantics.dispose();
  });

  testWidgets('with reduced motion the page fades', (t) async {
    await open(
      t,
      pagesOf(8, controller: controller, motion: FlipBookMotion.reduced),
    );
    controller.next();
    expect(controller.pageIndex, 1);
    await t.pump();
    final fade = t.widget<FadeTransition>(find.byType(FadeTransition)).opacity;
    expect(fade.value, lessThan(0.5));
    await t.pump(const Duration(milliseconds: 170));
    expect(fade.value, 1);
  });

  testWidgets('two books on the same screen do not mix', (t) async {
    final other = FlipBookController();
    addTearDown(other.dispose);
    await t.pumpWidget(
      Directionality(
        textDirection: TextDirection.ltr,
        child: Column(
          children: [
            Expanded(child: pagesOf(8, controller: controller)),
            Expanded(child: pagesOf(5, controller: other)),
          ],
        ),
      ),
    );
    controller.goTo(3);
    other.next();
    await t.pumpAndSettle();
    expect((controller.pageIndex, other.pageIndex), (3, 1));
  });

  testWidgets('removed in the middle of a turn, leaves nothing running', (
    t,
  ) async {
    await open(t, pagesOf(8, controller: controller));
    controller.next();
    await t.pump(const Duration(milliseconds: 100));
    await t.pumpWidget(const SizedBox());
    expect(t.binding.transientCallbackCount, 0);
    controller.next();
  });
}
