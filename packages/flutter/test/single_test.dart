import 'package:flutter/gestures.dart';
import 'package:flutter/widgets.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:foliflip/foliflip.dart';

import 'support.dart';

void main() {
  void onPage(int n) => expect(find.text('Page $n of 8'), findsOneWidget);

  testWidgets('drags forward and back, and lets go halfway', (t) async {
    final r = await open(t, pagesOf(8));
    final right = r.bottomRight - const Offset(10, 10);
    final left = r.bottomLeft + const Offset(10, -10);
    onPage(1);
    await drag(t, right, const Offset(-40, -30));
    onPage(1);
    await drag(t, right, const Offset(-420, -60));
    onPage(2);
    await drag(t, left, const Offset(420, -60));
    onPage(1);
    await drag(t, left, const Offset(420, -60));
    onPage(1);
    // From the edge, away from the corners.
    await drag(t, r.centerRight - const Offset(10, 0), const Offset(-420, 0));
    onPage(2);
    await drag(t, r.centerLeft + const Offset(10, 0), const Offset(420, 0));
    onPage(1);
  });

  testWidgets('catches the sheet while it falls back', (t) async {
    final r = await open(t, pagesOf(8));
    final from = r.centerRight - const Offset(10, 0);
    final first = await t.startGesture(from);
    await first.moveBy(const Offset(-200, 0));
    await t.pump(const Duration(milliseconds: 16));
    await first.moveBy(const Offset(-50, 0));
    await t.pump(const Duration(milliseconds: 16));
    await t.pump(const Duration(milliseconds: 300));
    await first.up();
    await t.pump(const Duration(milliseconds: 16));
    await t.pump(const Duration(milliseconds: 100));
    final second = await t.startGesture(from - const Offset(250, 0));
    for (var i = 0; i < 5; i++) {
      await second.moveBy(const Offset(-50, 0));
      await t.pump(const Duration(milliseconds: 16));
    }
    await t.pump(const Duration(milliseconds: 300));
    await second.up();
    await t.pumpAndSettle();
    onPage(2);
  });

  testWidgets('swipes in a row turn one page each', (t) async {
    final r = await open(t, pagesOf(8));
    final v = viewerOf(t);
    final right = r.centerLeft + Offset(r.width * 0.8, 0);
    for (var i = 0; i < 4; i++) {
      await swipe(t, right, -r.width * 0.45);
      expect(v.turn, isNotNull, reason: 'the sheet is still in the air');
    }
    await t.pumpAndSettle();
    onPage(5);
    // One forward and, with the sheet still in the air, one back.
    await swipe(t, right, -r.width * 0.45);
    await swipe(t, r.centerLeft + Offset(r.width * 0.4, 0), r.width * 0.45);
    await t.pumpAndSettle();
    onPage(5);
  });

  testWidgets('going back, the page comes with the finger from anywhere', (
    t,
  ) async {
    final r = await open(t, pagesOf(8, initialPageIndex: 2));
    final g = await t.startGesture(r.center);
    for (var i = 0; i < 5; i++) {
      await g.moveBy(const Offset(12, 0));
      await t.pump(const Duration(milliseconds: 30));
    }
    await t.pump(const Duration(milliseconds: 300));
    // The edge advances what the finger advanced since the drag began.
    expect(viewerOf(t).sheet!.mx, inInclusiveRange(30, 61));
    await g.up();
    await t.pumpAndSettle();
    onPage(3); // too short
    for (final (from, page) in [(0.4, 2), (0.6, 1)]) {
      final g = await t.startGesture(r.centerLeft + Offset(r.width * from, 0));
      for (var i = 0; i < 10; i++) {
        await g.moveBy(Offset(r.width * 0.034, 1));
        await t.pump(const Duration(milliseconds: 30));
      }
      await g.up();
      await t.pumpAndSettle();
      onPage(page);
    }
  });

  testWidgets('the sheet fades as it leaves', (t) async {
    final controller = FlipBookController();
    addTearDown(controller.dispose);
    await open(t, pagesOf(8, controller: controller));
    final v = viewerOf(t);
    controller.next();
    await t.pump();
    final seen = <double>[];
    while (v.turn != null) {
      seen.add(v.fade);
      await t.pump(const Duration(milliseconds: 16));
    }
    expect(seen.first, 1);
    expect(seen.last, lessThan(0.1));
  });

  testWidgets('a vertical move away from the corners does nothing', (t) async {
    final r = await open(t, pagesOf(8));
    final g = await t.startGesture(r.center);
    for (var i = 0; i < 5; i++) {
      await g.moveBy(const Offset(-2, 30));
      await t.pump(const Duration(milliseconds: 16));
    }
    expect(viewerOf(t).turn, isNull);
    await g.up();
    await t.pumpAndSettle();
    onPage(1);
  });

  testWidgets('goes back when the system takes the gesture away', (t) async {
    final r = await open(t, pagesOf(8));
    final g = await t.startGesture(r.bottomRight - const Offset(10, 10));
    for (var i = 0; i < 10; i++) {
      await g.moveBy(const Offset(-42, 0));
      await t.pump(const Duration(milliseconds: 16));
    }
    await g.cancel();
    await t.pumpAndSettle();
    onPage(1);
  });

  testWidgets('a second finger gives the sheet back, and frees the book', (
    t,
  ) async {
    // With zoom, the third finger and the one that rests are a pinch.
    final r = await open(t, pagesOf(8, zoom: false));
    Future<void> pull(TestGesture g) async {
      for (var i = 0; i < 5; i++) {
        await g.moveBy(Offset(-r.width * 0.09, 0));
        await t.pump(const Duration(milliseconds: 16));
      }
    }

    final from = r.centerLeft + Offset(r.width * 0.8, 0);
    final first = await t.startGesture(from, pointer: 1);
    await pull(first);
    final second = await t.startGesture(
      r.bottomLeft + const Offset(40, -40),
      pointer: 2,
    );
    await t.pumpAndSettle();
    onPage(1);
    await second.up();
    // The first one is still down, resting.
    final third = await t.startGesture(from, pointer: 3);
    await pull(third);
    await third.up();
    await first.up();
    await t.pumpAndSettle();
    onPage(2);
  });

  testWidgets(
    'a caught sheet follows from the first pixel, and a nudge decides',
    (t) async {
      final controller = FlipBookController();
      addTearDown(controller.dispose);
      final r = await open(t, pagesOf(8, controller: controller));
      final v = viewerOf(t);
      controller.next();
      await t.pump();
      await t.pump(const Duration(milliseconds: 200));
      final g = await t.startGesture(r.center);
      final before = v.sheet!.mx;
      await g.moveBy(const Offset(6, 0));
      await t.pump(const Duration(milliseconds: 16));
      await t.pump(const Duration(milliseconds: 300));
      expect(v.sheet!.mx, greaterThan(before + 1));
      // Back where it came from: it was on its way, and now it is not.
      await g.moveBy(const Offset(8, 0));
      await t.pump(const Duration(milliseconds: 300));
      await g.up();
      await t.pumpAndSettle();
      onPage(1);
    },
  );

  testWidgets('a button takes the sheet from the finger for good', (t) async {
    final controller = FlipBookController();
    addTearDown(controller.dispose);
    final r = await open(t, pagesOf(8, controller: controller));
    final g = await t.startGesture(r.centerRight - const Offset(60, 0));
    for (var i = 0; i < 3; i++) {
      await g.moveBy(const Offset(-20, 0));
      await t.pump(const Duration(milliseconds: 16));
    }
    controller.next();
    await t.pump(const Duration(milliseconds: 16));
    await g.moveBy(const Offset(60, 0));
    await t.pump(const Duration(milliseconds: 100));
    await g.up();
    await t.pumpAndSettle();
    onPage(2);
  });

  testWidgets('a start that trembles upwards does not lose the turn', (
    t,
  ) async {
    final r = await open(t, pagesOf(8));
    final g = await t.startGesture(r.centerLeft + Offset(r.width * 0.8, 0));
    await g.moveBy(const Offset(-5, 19));
    await t.pump(const Duration(milliseconds: 16));
    for (var i = 0; i < 6; i++) {
      await g.moveBy(Offset(-r.width * 0.08, 0));
      await t.pump(const Duration(milliseconds: 16));
    }
    await g.up();
    await t.pumpAndSettle();
    onPage(2);
  });

  testWidgets('with reduced motion the sheet lands when let go', (t) async {
    final r = await open(t, pagesOf(8), reduced: true);
    final v = viewerOf(t);
    final g = await t.startGesture(r.centerLeft + Offset(r.width * 0.8, 0));
    for (var i = 0; i < 5; i++) {
      await g.moveBy(Offset(-r.width * 0.09, 0));
      await t.pump(const Duration(milliseconds: 16));
    }
    expect(v.turn, isNotNull, reason: 'it still follows the finger');
    await g.up();
    expect(v.turn, isNull);
    expect(v.pos, 1);
    await t.pumpAndSettle();
  });

  testWidgets('the app can chain turns from onTurnEnd', (t) async {
    final controller = FlipBookController();
    addTearDown(controller.dispose);
    final seen = <int>[];
    await open(
      t,
      pagesOf(
        8,
        controller: controller,
        onTurnEnd: (e) {
          seen.add(e.pageIndex);
          if (seen.length < 5) controller.next();
          if (seen.length >= 5 && seen.length < 10) controller.prev();
        },
      ),
    );
    controller.next();
    await t.pumpAndSettle();
    expect(seen, [1, 2, 3, 4, 5, 4, 3, 2, 1, 0]);
  });

  testWidgets('a new size in the middle of a turn completes it', (t) async {
    final controller = FlipBookController();
    addTearDown(controller.dispose);
    final seen = <int>[];
    await open(
      t,
      pagesOf(
        8,
        controller: controller,
        onPageChange: (e) => seen.add(e.pageIndex),
      ),
    );
    controller.goTo(2);
    await t.pump();
    await t.pump(const Duration(milliseconds: 100));
    await t.binding.setSurfaceSize(const Size(1000, 600));
    await t.pumpAndSettle();
    onPage(3);
    expect(seen, [2]);
    final r = bookRect(t);
    await drag(
      t,
      r.bottomRight - const Offset(10, 10),
      Offset(-r.width * 0.8, 0),
    );
    onPage(4);
  });

  testWidgets('a button inside the page answers and keeps its count', (
    t,
  ) async {
    await open(t, pagesOf(8));
    await t.tap(find.text('Tap 0: 0').hitTestable());
    await t.pump();
    expect(find.text('Tap 0: 1').hitTestable(), findsOneWidget);
    await t.tap(find.bySemanticsLabel('Next page'));
    await t.pumpAndSettle();
    onPage(2);
    expect(find.text('Tap 1: 0').hitTestable(), findsOneWidget);
    expect(find.text('Tap 0: 1').hitTestable(), findsNothing);
    await t.tap(find.bySemanticsLabel('Previous page'));
    await t.pumpAndSettle();
    expect(find.text('Tap 0: 1').hitTestable(), findsOneWidget);
  });

  testWidgets('a vertical move scrolls the list around the book', (t) async {
    await t.binding.setSurfaceSize(const Size(600, 1000));
    addTearDown(() => t.binding.setSurfaceSize(null));
    final scroll = ScrollController();
    addTearDown(scroll.dispose);
    await t.pumpWidget(
      WidgetsApp(
        color: const Color(0xFFFFFFFF),
        builder: (_, _) => SingleChildScrollView(
          controller: scroll,
          child: Column(
            children: [
              SizedBox(height: 900, child: pagesOf(3)),
              const SizedBox(height: 900),
            ],
          ),
        ),
      ),
    );
    final r = bookRect(t);
    await t.dragFrom(r.center, const Offset(5, -200));
    await t.pumpAndSettle();
    expect(scroll.offset, greaterThan(100));
    scroll.jumpTo(0);
    await t.pump();
    await drag(t, r.centerRight - const Offset(60, 0), const Offset(-300, 10));
    expect(scroll.offset, 0);
    expect(find.text('Page 2 of 3'), findsOneWidget);
    // From a corner it lifts the sheet, but the last page has none to lift.
    final corner = r.bottomRight - const Offset(20, 20);
    await t.dragFrom(corner, const Offset(0, -200));
    await t.pumpAndSettle();
    expect(scroll.offset, 0);
    await drag(t, r.centerRight - const Offset(60, 0), const Offset(-300, 10));
    expect(find.text('Page 3 of 3'), findsOneWidget);
    await t.dragFrom(corner, const Offset(0, -200));
    await t.pumpAndSettle();
    expect(scroll.offset, greaterThan(100));
  });

  testWidgets('a shaky click of the mouse on a corner is still a click', (
    t,
  ) async {
    await open(
      t,
      pagesOf(
        8,
        renderPage: (_, i) =>
            Align(alignment: Alignment.bottomRight, child: LivePage(i)),
      ),
    );
    final v = viewerOf(t);
    final mouse = await t.startGesture(
      bookRect(t).bottomRight - const Offset(30, 10),
      kind: PointerDeviceKind.mouse,
    );
    await mouse.moveBy(const Offset(0, -5));
    await t.pump();
    expect(v.turn, isNull);
    await mouse.moveBy(const Offset(0, -6));
    await t.pump();
    expect(v.turn, isNotNull);
    await mouse.up();
    await t.pumpAndSettle();
    onPage(1);
  });

  testWidgets('a tap turns the page only with tapToTurn', (t) async {
    final r = await open(t, pagesOf(8));
    final right = r.centerRight - const Offset(20, 0);
    await t.tapAt(right);
    await t.pumpAndSettle();
    onPage(1);
    await open(t, pagesOf(8, tapToTurn: true));
    // The second one arrives with the first sheet still in the air.
    await t.tapAt(right);
    await t.pump(const Duration(milliseconds: 50));
    await t.tapAt(right);
    await t.pumpAndSettle();
    onPage(3);
    await t.tapAt(r.centerLeft + const Offset(20, 0));
    await t.pumpAndSettle();
    onPage(2);
    // A button of the page keeps its tap.
    await t.tap(find.text('Tap 1: 0').hitTestable());
    await t.pumpAndSettle();
    onPage(2);
    expect(find.text('Tap 1: 1'), findsOneWidget);
  });

  testWidgets('without drag the finger does nothing', (t) async {
    final r = await open(t, pagesOf(8, drag: false));
    await drag(t, r.centerRight - const Offset(10, 0), const Offset(-420, 0));
    onPage(1);
  });

  testWidgets('right to left, everything is mirrored', (t) async {
    final r = await open(t, pagesOf(8, direction: TextDirection.rtl));
    await drag(t, r.bottomLeft + const Offset(10, -10), const Offset(420, -60));
    onPage(2);
    await drag(t, r.centerLeft + const Offset(60, 0), const Offset(300, 0));
    onPage(3);
    await drag(t, r.centerRight - const Offset(60, 0), const Offset(-300, 0));
    onPage(2);
    expect(
      t.getCenter(find.bySemanticsLabel('Next page')).dx,
      lessThan(t.getCenter(find.bySemanticsLabel('Previous page')).dx),
    );
  });
}
