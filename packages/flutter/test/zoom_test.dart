// isSemantics, which replaces containsSemantics, is not in Flutter 3.38.
// ignore_for_file: deprecated_member_use
import 'dart:async';
import 'dart:ui' as ui;

import 'package:flutter/gestures.dart';
import 'package:flutter/services.dart';
import 'package:flutter/widgets.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:foliflip/foliflip.dart';

import 'support.dart';

const wide = Size(1200, 800);

double scaleOf(WidgetTester t) => bookRect(t).width / viewerOf(t).bookWidth;

/// The point of the book, in its own pixels, that is seen at [at].
Offset under(WidgetTester t, Offset at) =>
    (at - bookRect(t).topLeft) / scaleOf(t);

Matcher near(Offset p, [double by = 1]) => within(distance: by, from: p);

Finder button(String name) => find.bySemanticsLabel(name);

/// Moves the fingers together, 16 ms at a time.
Future<void> moveAll(
  WidgetTester t,
  Map<TestGesture, (Offset, Offset)> fingers, {
  int steps = 8,
}) async {
  for (var i = 1; i <= steps; i++) {
    for (final MapEntry(key: g, value: (from, to)) in fingers.entries) {
      await g.moveTo(
        Offset.lerp(from, to, i / steps)!,
        timeStamp: Duration(milliseconds: 16 * i),
      );
    }
    await t.pump(const Duration(milliseconds: 16));
  }
}

Future<void> pinch(
  WidgetTester t,
  (Offset, Offset) a,
  (Offset, Offset) b,
) async {
  final one = await t.startGesture(a.$1);
  final two = await t.startGesture(b.$1);
  await moveAll(t, {one: a, two: b});
  await one.up();
  await two.up();
  await t.pumpAndSettle();
}

Future<void> doubleTap(WidgetTester t, Offset at) async {
  await t.tapAt(at);
  await t.pump(const Duration(milliseconds: 80));
  await t.tapAt(at);
  await t.pumpAndSettle();
}

Future<void> wheel(
  WidgetTester t,
  Offset at,
  Offset by, {
  bool ctrl = false,
}) async {
  if (ctrl) await t.sendKeyDownEvent(LogicalKeyboardKey.controlLeft);
  final mouse = TestPointer(90, PointerDeviceKind.mouse)..hover(at);
  await t.sendEventToBinding(mouse.scroll(by));
  if (ctrl) await t.sendKeyUpEvent(LogicalKeyboardKey.controlLeft);
  await t.pump(const Duration(milliseconds: 200));
  await t.pump();
}

void main() {
  late FlipBookController controller;
  late List<String> log;
  setUp(() {
    controller = FlipBookController();
    log = [];
  });
  tearDown(() => controller.dispose());

  FlipBook pages(
    int count, {
    bool drag = true,
    bool tapToTurn = false,
    bool zoom = true,
    int initialPageIndex = 0,
    FlipBookSpread spread = FlipBookSpread.single,
    FlipBookMotion motion = FlipBookMotion.auto,
    Widget Function(BuildContext, int)? renderPage,
  }) => pagesOf(
    count,
    controller: controller,
    drag: drag,
    tapToTurn: tapToTurn,
    zoom: zoom,
    initialPageIndex: initialPageIndex,
    spread: spread,
    motion: motion,
    renderPage: renderPage,
    onTurnStart: (e) => log.add('start ${e.to}'),
    onTurnEnd: (e) => log.add('end ${e.completed}'),
  );

  group('fingers', () {
    testWidgets('a pinch enlarges around them, from 1 to 4 times', (t) async {
      final r = await open(t, pages(8));
      const middle = Offset(200, 400);
      final before = under(t, middle);
      await pinch(
        t,
        (const Offset(150, 400), const Offset(80, 400)),
        (const Offset(250, 400), const Offset(320, 400)),
      );
      expect(scaleOf(t), closeTo(2.4, 0.01));
      expect(under(t, middle), near(before));
      await pinch(
        t,
        (const Offset(290, 400), const Offset(20, 400)),
        (const Offset(310, 400), const Offset(580, 400)),
      );
      expect(scaleOf(t), closeTo(4, 0.001));
      await pinch(
        t,
        (const Offset(20, 400), const Offset(290, 400)),
        (const Offset(580, 400), const Offset(310, 400)),
      );
      expect(bookRect(t), r);
      expect(log, isEmpty);
      expect(controller.pageIndex, 0);
    });

    testWidgets('one moves the enlarged book, to its edges and no further', (
      t,
    ) async {
      await open(t, pages(8));
      await t.tap(button('Zoom in'));
      await t.pumpAndSettle();
      expect(scaleOf(t), closeTo(2.5, 0.001));
      final a = bookRect(t);
      await drag(t, const Offset(300, 500), const Offset(-100, -50));
      final b = bookRect(t);
      // The first pixels only tell a move from a tap.
      expect(b.topLeft, near(a.topLeft + const Offset(-90, -45), 20));
      for (var i = 0; i < 8; i++) {
        await drag(t, const Offset(560, 900), const Offset(-500, -800));
      }
      expect(bookRect(t).right, closeTo(600, 0.5));
      expect(bookRect(t).bottom, closeTo(940, 0.5));
      expect(log, isEmpty);
      // At normal size it turns the page again.
      await t.tap(button('Zoom out'));
      await t.pumpAndSettle();
      await drag(t, const Offset(560, 500), const Offset(-420, 0));
      expect(controller.pageIndex, 1);
    });

    testWidgets('goes on a little when it lets go moving', (t) async {
      await open(t, pages(8));
      await t.tap(button('Zoom in'));
      await t.pumpAndSettle();
      final g = await t.startGesture(const Offset(400, 500));
      await moveAll(t, {
        g: (const Offset(400, 500), const Offset(320, 500)),
      }, steps: 5);
      final a = bookRect(t).left;
      await g.up(timeStamp: const Duration(milliseconds: 82));
      await t.pumpAndSettle();
      // 80 px in 80 ms is 1000 px/s, and 0.18 seconds of it.
      expect(a - bookRect(t).left, closeTo(180, 15));
    });

    testWidgets('with reduced motion nothing glides', (t) async {
      await open(t, pages(8, motion: FlipBookMotion.reduced));
      await t.tap(button('Zoom in'));
      await t.pump();
      expect(scaleOf(t), closeTo(2.5, 0.001));
      final g = await t.startGesture(const Offset(400, 500));
      await moveAll(t, {g: (const Offset(400, 500), const Offset(320, 500))});
      final a = bookRect(t);
      await g.up(timeStamp: const Duration(milliseconds: 130));
      await t.pumpAndSettle();
      expect(bookRect(t), a);
      controller.next();
      await t.pump();
      expect((controller.pageIndex, scaleOf(t)), (1, 1));
      await t.pumpAndSettle();
    });

    testWidgets('lifting one of two goes on with the other, without a jump', (
      t,
    ) async {
      await open(t, pages(8));
      final one = await t.startGesture(const Offset(250, 400));
      final two = await t.startGesture(const Offset(350, 400));
      await moveAll(t, {
        one: (const Offset(250, 400), const Offset(150, 400)),
        two: (const Offset(350, 400), const Offset(450, 400)),
      });
      final a = bookRect(t);
      expect(scaleOf(t), closeTo(3, 0.001));
      await two.up();
      await t.pump();
      expect(bookRect(t), a);
      await one.moveBy(const Offset(-20, -10));
      await t.pump();
      expect(bookRect(t).topLeft, near(a.topLeft + const Offset(-20, -10)));
      await t.pump(const Duration(milliseconds: 200));
      await one.up();
      await t.pumpAndSettle();
      expect(log, isEmpty);
    });

    testWidgets('lifting one past the limits does not jump either', (t) async {
      await open(t, pages(8));
      final one = await t.startGesture(const Offset(280, 120));
      final two = await t.startGesture(const Offset(320, 120));
      await moveAll(t, {
        one: (const Offset(280, 120), const Offset(150, 700)),
        two: (const Offset(320, 120), const Offset(450, 700)),
      });
      final a = bookRect(t);
      expect(scaleOf(t), closeTo(4.8, 0.001));
      expect(a.top, greaterThan(0));
      await two.up();
      await one.moveBy(const Offset(-20, -10));
      await t.pump();
      expect(bookRect(t).topLeft, near(a.topLeft + const Offset(-20, -10)));
      await t.pump(const Duration(milliseconds: 200));
      await one.up();
      await t.pumpAndSettle();
      expect(scaleOf(t), closeTo(4, 0.001));
      expect(bookRect(t).top, lessThanOrEqualTo(0.01));
    });

    testWidgets('a second one gives the sheet back and zooms', (t) async {
      await open(t, pages(8));
      final one = await t.startGesture(const Offset(550, 500));
      await moveAll(t, {one: (const Offset(550, 500), const Offset(350, 500))});
      expect(viewerOf(t).held, isTrue);
      final two = await t.startGesture(const Offset(450, 500));
      await moveAll(t, {
        one: (const Offset(350, 500), const Offset(300, 500)),
        two: (const Offset(450, 500), const Offset(500, 500)),
      });
      await one.up();
      await two.up();
      await t.pumpAndSettle();
      expect(log, ['start 1', 'end false']);
      expect(controller.pageIndex, 0);
      expect(scaleOf(t), closeTo(2, 0.01));
    });

    testWidgets('if the sheet was falling, the new page is enlarged', (
      t,
    ) async {
      await open(t, pages(8));
      controller.next();
      await t.pump();
      await t.pump(const Duration(milliseconds: 300));
      await pinch(
        t,
        (const Offset(250, 400), const Offset(200, 400)),
        (const Offset(350, 400), const Offset(400, 400)),
      );
      expect(log, ['start 1', 'end true']);
      expect(controller.pageIndex, 1);
      expect(scaleOf(t), closeTo(2, 0.01));
    });

    testWidgets('one that comes down on the way back turns the page', (
      t,
    ) async {
      await open(t, pages(8));
      await t.tap(button('Zoom in'));
      await t.pumpAndSettle();
      await t.tap(button('Zoom out'));
      await t.pump();
      await t.pump(const Duration(milliseconds: 40));
      final g = await t.startGesture(const Offset(550, 500));
      await t.pump();
      expect(scaleOf(t), 1);
      await moveAll(t, {g: (const Offset(550, 500), const Offset(350, 500))});
      await t.pump(const Duration(milliseconds: 300));
      // The sheet is under the finger, not where the enlarged book had it.
      final v = viewerOf(t);
      expect(v.sheet!.mx, closeTo((350 - 24 + v.w) / 2, 20));
      await g.up();
      await t.pumpAndSettle();
      expect(controller.pageIndex, 1);
    });

    testWidgets('the mouse drags the enlarged book', (t) async {
      await open(t, pages(8), size: wide);
      await t.tap(button('Zoom in'));
      await t.pumpAndSettle();
      final a = bookRect(t);
      final g = await t.startGesture(
        const Offset(600, 400),
        kind: PointerDeviceKind.mouse,
      );
      await moveAll(t, {g: (const Offset(600, 400), const Offset(600, 340))});
      await t.pump(const Duration(milliseconds: 200));
      await g.up();
      await t.pumpAndSettle();
      expect(bookRect(t).top, closeTo(a.top - 55, 6));
      expect(log, isEmpty);
    });

    testWidgets('a pinch works without drag, and nothing does without zoom', (
      t,
    ) async {
      const a = (Offset(250, 400), Offset(200, 400));
      const b = (Offset(350, 400), Offset(400, 400));
      await open(t, pages(8, drag: false));
      await pinch(t, a, b);
      expect(scaleOf(t), closeTo(2, 0.01));
      await open(t, pages(8, zoom: false));
      await t.pumpAndSettle();
      expect(scaleOf(t), 1);
      await pinch(t, a, b);
      await doubleTap(t, const Offset(200, 400));
      await wheel(t, const Offset(200, 400), const Offset(0, -100), ctrl: true);
      await t.sendKeyEvent(LogicalKeyboardKey.numpadAdd);
      await t.pumpAndSettle();
      expect(scaleOf(t), 1);
      expect(button('Zoom in'), findsNothing);
    });
  });

  group('taps', () {
    testWidgets('a double one enlarges at the finger, and another goes back', (
      t,
    ) async {
      final r = await open(t, pages(8));
      const at = Offset(200, 400);
      final before = under(t, at);
      await doubleTap(t, at);
      expect(scaleOf(t), closeTo(2.5, 0.001));
      expect(under(t, at), near(before));
      await t.pump(const Duration(milliseconds: 400));
      await doubleTap(t, const Offset(300, 700));
      expect(bookRect(t), r);
    });

    testWidgets('two that are far apart do not zoom', (t) async {
      await open(t, pages(8));
      await t.tapAt(const Offset(200, 300));
      await t.tapAt(const Offset(200, 500));
      await t.pumpAndSettle();
      expect(scaleOf(t), 1);
      final late = await t.startGesture(const Offset(400, 300));
      await late.up(timeStamp: const Duration(milliseconds: 100));
      final next = TestPointer(77);
      await t.sendEventToBinding(
        next.down(
          const Offset(400, 300),
          timeStamp: const Duration(milliseconds: 500),
        ),
      );
      await t.sendEventToBinding(
        next.up(timeStamp: const Duration(milliseconds: 560)),
      );
      await t.pumpAndSettle();
      expect(scaleOf(t), 1);
    });

    testWidgets('a button of a page answers at once, with and without zoom', (
      t,
    ) async {
      await open(t, pages(8));
      final spot = t.getCenter(find.text('Tap 0: 0').hitTestable());
      await t.tapAt(spot);
      await t.pump();
      expect(find.text('Tap 0: 1'), findsOneWidget);
      await t.tapAt(spot);
      await t.pumpAndSettle();
      expect(find.text('Tap 0: 2'), findsOneWidget);
      expect(scaleOf(t), 1);
      await t.tap(button('Zoom in'));
      await t.pumpAndSettle();
      await t.tap(find.text('Tap 0: 2').hitTestable());
      await t.pump();
      expect(find.text('Tap 0: 3'), findsOneWidget);
      // Moving the book from it is not a tap.
      final a = bookRect(t);
      await drag(
        t,
        t.getCenter(find.text('Tap 0: 3').hitTestable()),
        const Offset(-60, 0),
      );
      expect(find.text('Tap 0: 3'), findsOneWidget);
      expect(bookRect(t).left, lessThan(a.left - 30));
      expect(scaleOf(t), closeTo(2.5, 0.001));
    });

    testWidgets('what is around the book still gets a tap', (t) async {
      var taps = 0;
      await t.pumpWidget(
        WidgetsApp(
          color: const Color(0xFFFFFFFF),
          builder: (_, _) =>
              GestureDetector(onTap: () => taps++, child: pages(3)),
        ),
      );
      await t.tapAt(bookRect(t).topLeft + const Offset(60, 60));
      expect(taps, 1);
    });

    testWidgets('with tapToTurn they do not zoom, nor turn once enlarged', (
      t,
    ) async {
      await open(t, pages(8, tapToTurn: true));
      await t.tapAt(const Offset(500, 300));
      await t.tapAt(const Offset(500, 300));
      await t.pumpAndSettle();
      expect((controller.pageIndex, scaleOf(t)), (2, 1));
      await t.tap(button('Zoom in'));
      await t.pumpAndSettle();
      await doubleTap(t, const Offset(500, 300));
      expect(controller.pageIndex, 2);
      expect(scaleOf(t), closeTo(2.5, 0.001));
    });
  });

  group('buttons, keyboard and wheel', () {
    testWidgets('the buttons stop at the limits', (t) async {
      final semantics = t.ensureSemantics();
      await open(t, pages(8));
      Matcher enabled(bool on) =>
          containsSemantics(isButton: true, isEnabled: on, hasTapAction: on);
      final more = find.semantics.byLabel('Zoom in');
      final less = find.semantics.byLabel('Zoom out');
      expect(less, enabled(false));
      expect(more, enabled(true));
      for (final (tap, scale) in [
        (more, 2.5),
        (more, 4.0),
        (less, 2.5),
        (less, 1.0),
        (more, 2.5),
        (more, 4.0),
      ]) {
        t.semantics.tap(tap);
        await t.pumpAndSettle();
        expect(scaleOf(t), closeTo(scale, 0.001));
      }
      expect(less, enabled(true));
      expect(more, enabled(false));
      semantics.dispose();
    });

    testWidgets('the four fit in a narrow phone', (t) async {
      await open(t, pages(8), size: const Size(320, 640));
      expect(t.takeException(), isNull);
      expect(t.getRect(button('Zoom out')).left, greaterThanOrEqualTo(0));
      expect(t.getRect(button('Zoom in')).right, lessThanOrEqualTo(320));
      expect(
        t.getRect(button('Zoom out')).right,
        lessThanOrEqualTo(t.getRect(button('Previous page')).left),
      );
    });

    testWidgets('the keys move the book, and Escape goes back', (t) async {
      await open(t, pages(8));
      await t.sendKeyEvent(LogicalKeyboardKey.tab);
      Future<Rect> press(LogicalKeyboardKey key) async {
        await t.sendKeyEvent(key);
        await t.pumpAndSettle();
        return bookRect(t);
      }

      final r = bookRect(t);
      await press(LogicalKeyboardKey.numpadAdd);
      expect(scaleOf(t), closeTo(1.5, 0.001));
      final a = await press(LogicalKeyboardKey.numpadAdd);
      expect(scaleOf(t), closeTo(2.25, 0.001));
      expect(
        (await press(LogicalKeyboardKey.arrowRight)).left,
        closeTo(a.left - 180, 1),
      );
      expect(
        (await press(LogicalKeyboardKey.arrowDown)).top,
        closeTo(a.top - 282, 1),
      );
      await press(LogicalKeyboardKey.arrowUp);
      expect(await press(LogicalKeyboardKey.arrowLeft), a);
      await press(LogicalKeyboardKey.minus);
      expect(scaleOf(t), closeTo(1.5, 0.001));
      expect(log, isEmpty);
      expect(await press(LogicalKeyboardKey.escape), r);
      await press(LogicalKeyboardKey.arrowRight);
      expect(controller.pageIndex, 1);
    });

    testWidgets('Tab brings into sight what gets the focus', (t) async {
      await open(
        t,
        pages(
          8,
          renderPage: (_, i) => Align(
            alignment: Alignment.bottomRight,
            child: Focus(
              child: SizedBox.square(key: Key('low $i'), dimension: 9),
            ),
          ),
        ),
      );
      final low = find.byKey(const Key('low 0'));
      await t.sendKeyEvent(LogicalKeyboardKey.tab);
      await t.pump();
      await t.sendKeyEvent(LogicalKeyboardKey.numpadAdd);
      await t.sendKeyEvent(LogicalKeyboardKey.numpadAdd);
      await t.pumpAndSettle();
      expect(scaleOf(t), greaterThan(1.4));
      const stage = Rect.fromLTRB(0, 0, 600, 940);
      expect(stage.contains(t.getCenter(low)), isFalse);
      await t.sendKeyEvent(LogicalKeyboardKey.tab);
      await t.pumpAndSettle();
      expect(stage.contains(t.getCenter(low)), isTrue);
    });

    testWidgets('Ctrl and the wheel zoom at the mouse, and the wheel moves', (
      t,
    ) async {
      await open(t, pages(8));
      const at = Offset(200, 400);
      final before = under(t, at);
      await wheel(t, at, const Offset(0, -100), ctrl: true);
      expect(scaleOf(t), closeTo(1.284, 0.001));
      await wheel(t, at, const Offset(0, -100), ctrl: true);
      await wheel(t, at, const Offset(0, -100), ctrl: true);
      expect(under(t, at), near(before));
      final a = bookRect(t);
      await wheel(t, at, const Offset(20, 50));
      expect(bookRect(t).topLeft, near(a.topLeft - const Offset(20, 50)));
      for (var i = 0; i < 9; i++) {
        await wheel(t, at, const Offset(0, 100), ctrl: true);
      }
      expect(scaleOf(t), 1);
    });

    testWidgets('nothing stops the way back to normal size', (t) async {
      await open(t, pages(8));
      await t.sendKeyEvent(LogicalKeyboardKey.tab);
      Future<void> goBack(Future<void> Function() meanwhile) async {
        await t.tap(button('Zoom in'));
        await t.pumpAndSettle();
        await t.sendKeyEvent(LogicalKeyboardKey.escape);
        await t.pump();
        await t.pump(const Duration(milliseconds: 50));
        expect(scaleOf(t), greaterThan(1));
        await meanwhile();
        await t.pumpAndSettle();
        expect(scaleOf(t), 1);
      }

      await goBack(() => t.sendKeyEvent(LogicalKeyboardKey.arrowRight));
      expect(controller.pageIndex, 1);
      await goBack(() async {
        const at = Offset(300, 400);
        final pad = await t.createGesture(kind: PointerDeviceKind.trackpad);
        await pad.panZoomStart(at);
        await pad.panZoomUpdate(at, pan: const Offset(0, -40));
        await pad.panZoomEnd();
      });
    });

    testWidgets('quick presses count one by one, also before a frame', (
      t,
    ) async {
      await open(t, pages(8));
      await t.sendKeyEvent(LogicalKeyboardKey.tab);
      for (final wait in [0, 50]) {
        Future<void> twice(Future<void> Function() press) async {
          await press();
          if (wait > 0) await t.pump();
          if (wait > 0) await t.pump(Duration(milliseconds: wait));
          await press();
          await t.pumpAndSettle();
        }

        await twice(() => t.sendKeyEvent(LogicalKeyboardKey.numpadAdd));
        expect(scaleOf(t), closeTo(2.25, 0.001));
        final a = bookRect(t);
        await twice(() => t.sendKeyEvent(LogicalKeyboardKey.arrowRight));
        // Twice 180 px, up to the edge of the page.
        expect(bookRect(t).left, lessThan(a.left - 181));
        await twice(() => t.sendKeyEvent(LogicalKeyboardKey.minus));
        expect(scaleOf(t), closeTo(1, 0.001));
        await twice(() => t.tap(button('Zoom in')));
        expect(scaleOf(t), closeTo(4, 0.001));
        await twice(() => t.tap(button('Zoom out')));
        expect(scaleOf(t), 1);
      }
      expect(controller.pageIndex, 0);
    });

    testWidgets('the wheel or an arrow does not stop it on its way', (t) async {
      await open(t, pages(8));
      await t.sendKeyEvent(LogicalKeyboardKey.tab);
      for (final wait in [0, 50]) {
        for (final move in [
          () => wheel(t, const Offset(300, 400), const Offset(0, 9)),
          () => t.sendKeyEvent(LogicalKeyboardKey.arrowDown),
        ]) {
          await t.tap(button('Zoom in'));
          if (wait > 0) await t.pump();
          if (wait > 0) await t.pump(Duration(milliseconds: wait));
          await move();
          await t.pumpAndSettle();
          expect(scaleOf(t), closeTo(2.5, 0.001));
          await t.sendKeyEvent(LogicalKeyboardKey.escape);
          await t.pumpAndSettle();
        }
      }
      expect(controller.pageIndex, 0);
    });

    testWidgets('Escape cancels it before the first frame', (t) async {
      await open(t, pages(8));
      await t.sendKeyEvent(LogicalKeyboardKey.tab);
      await t.sendKeyEvent(LogicalKeyboardKey.numpadAdd);
      await t.sendKeyEvent(LogicalKeyboardKey.escape);
      await t.pumpAndSettle();
      expect(scaleOf(t), 1);
    });

    testWidgets('a finger that comes on its way does not cancel it', (t) async {
      await open(t, pages(8));
      Future<void> halfway() async {
        await t.tap(button('Zoom in'));
        await t.pump();
        await t.pump(const Duration(milliseconds: 50));
      }

      await halfway();
      await t.tapAt(const Offset(300, 400));
      await t.pumpAndSettle();
      expect(scaleOf(t), closeTo(2.5, 0.001));
      await halfway();
      await drag(t, const Offset(300, 400), const Offset(-60, 0));
      expect(scaleOf(t), closeTo(4, 0.001));
      expect(log, isEmpty);
    });

    testWidgets('a pinch on the trackpad zooms, and two fingers move', (
      t,
    ) async {
      await open(t, pages(8));
      const at = Offset(200, 400);
      final before = under(t, at);
      final pad = await t.createGesture(kind: PointerDeviceKind.trackpad);
      await pad.panZoomStart(at);
      await pad.panZoomUpdate(at, scale: 1.5);
      await pad.panZoomUpdate(at, scale: 2);
      await pad.panZoomEnd();
      await t.pumpAndSettle();
      expect(scaleOf(t), closeTo(2, 0.001));
      expect(under(t, at), near(before));
      final a = bookRect(t);
      await pad.panZoomStart(at);
      await pad.panZoomUpdate(at, pan: const Offset(-30, -40));
      await t.pump(const Duration(milliseconds: 200));
      await pad.panZoomEnd();
      await t.pumpAndSettle();
      expect(bookRect(t).topLeft, near(a.topLeft - const Offset(30, 40)));
    });
  });

  testWidgets('a list around the book scrolls only at normal size', (t) async {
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
              SizedBox(height: 900, child: pages(3)),
              const SizedBox(height: 900),
            ],
          ),
        ),
      ),
    );
    const at = Offset(300, 400);
    final pad = await t.createGesture(kind: PointerDeviceKind.trackpad);
    Future<void> check({required bool scrolls}) async {
      final moves = <Future<void> Function()>[
        () => t.dragFrom(at, const Offset(5, -200)),
        () => wheel(t, at, const Offset(0, 100)),
        () async {
          await pad.panZoomStart(at);
          await pad.panZoomUpdate(at, pan: const Offset(0, -60));
          await pad.panZoomUpdate(at, pan: const Offset(0, -120));
          await pad.panZoomEnd();
        },
      ];
      for (final (i, move) in moves.indexed) {
        await move();
        await t.pumpAndSettle();
        expect(scroll.offset, scrolls ? greaterThan(30) : 0, reason: '$i');
        scroll.jumpTo(0);
        await t.pump();
      }
    }

    await check(scrolls: true);
    // A finger that scrolls the list is not half of a pinch.
    final one = await t.startGesture(at);
    await one.moveBy(const Offset(0, -30));
    await one.moveBy(const Offset(0, -30));
    await t.pump();
    final two = await t.startGesture(at + const Offset(100, 0));
    await two.moveBy(const Offset(60, 0));
    await t.pump();
    expect(scaleOf(t), 1);
    await one.up();
    await two.up();
    await t.pumpAndSettle();
    scroll.jumpTo(0);
    controller.goTo(0, animate: false);
    await t.pumpAndSettle();

    await pinch(
      t,
      (const Offset(300, 350), const Offset(300, 250)),
      (const Offset(300, 450), const Offset(300, 550)),
    );
    expect(scroll.offset, 0);
    expect(scaleOf(t), closeTo(3, 0.01));
    await check(scrolls: false);
    controller.next();
    await t.pumpAndSettle();
    await check(scrolls: true);
  });

  testWidgets('zooming and moving build no page', (t) async {
    await open(t, pages(8));
    builds = 0;
    final contents = t.widgetList(find.byType(LivePage)).toList();
    await pinch(
      t,
      (const Offset(250, 400), const Offset(200, 400)),
      (const Offset(350, 400), const Offset(400, 400)),
    );
    await drag(t, const Offset(300, 500), const Offset(-100, -50));
    await wheel(t, const Offset(300, 500), const Offset(0, 50));
    expect(builds, 0);
    expect(t.widgetList(find.byType(LivePage)).toList(), contents);
  });

  testWidgets('turning goes back to normal size, and zooming again lasts', (
    t,
  ) async {
    await open(t, pages(8));
    Future<void> enlarge() async {
      await t.tap(button('Zoom in'));
      await t.pumpAndSettle();
      expect(scaleOf(t), closeTo(2.5, 0.001));
    }

    await t.sendKeyEvent(LogicalKeyboardKey.tab);
    var page = 0;
    for (final turn in <Future<void> Function()>[
      () async => controller.next(),
      () => t.tap(button('Next page')),
      () async => t.sendKeyEvent(LogicalKeyboardKey.pageDown),
    ]) {
      await enlarge();
      await turn();
      await t.pumpAndSettle();
      expect((controller.pageIndex, scaleOf(t)), (++page, 1));
    }
    await enlarge();
    controller.goTo(0, animate: false);
    await t.pump();
    expect((controller.pageIndex, scaleOf(t)), (0, 1));
    // Nowhere to go: it stays.
    await enlarge();
    controller.prev();
    await t.pumpAndSettle();
    expect(scaleOf(t), closeTo(2.5, 0.001));
    // With a finger on the book.
    final g = await t.startGesture(const Offset(300, 500));
    await g.moveBy(const Offset(-40, 0));
    controller.next();
    await t.pump();
    await g.moveBy(const Offset(-40, 0));
    await t.pump(const Duration(milliseconds: 50));
    await g.up();
    await t.pumpAndSettle();
    expect((controller.pageIndex, scaleOf(t)), (1, 1));
    // Enlarged while the sheet is in the air.
    controller.next();
    await t.pump();
    await t.pump(const Duration(milliseconds: 200));
    await t.tap(button('Zoom in'));
    await t.pumpAndSettle();
    expect(controller.pageIndex, 2);
    expect(scaleOf(t), closeTo(2.5, 0.001));
  });

  testWidgets('a new size keeps the place', (t) async {
    await open(t, pages(8, initialPageIndex: 4, spread: FlipBookSpread.auto));
    await doubleTap(t, const Offset(300, 700));
    // What the middle of the stage shows, inside the page 5.
    Offset spot(Size size) {
      final page = find.byType(LivePage).evaluate().map((e) => e.widget);
      expect(page.map((w) => (w as LivePage).index), contains(4));
      final r = t.getRect(
        find.byWidgetPredicate((w) => w is LivePage && w.index == 4),
      );
      final middle = Offset(size.width / 2, (size.height - 60) / 2);
      return Offset(
        (middle.dx - r.left) / r.width,
        (middle.dy - r.top) / r.height,
      );
    }

    final before = spot(const Size(600, 1000));
    for (final size in [const Size(500, 700), wide, const Size(600, 1000)]) {
      await t.binding.setSurfaceSize(size);
      await t.pumpAndSettle();
      expect(controller.visiblePages, contains(4));
      expect(scaleOf(t), closeTo(2.5, 0.001));
      expect(spot(size), near(before, 0.01), reason: '$size');
    }
    controller.goTo(0);
    await t.pumpAndSettle();
    expect(scaleOf(t), 1);
  });

  testWidgets('one page fits the size that comes with a jump', (t) async {
    await open(t, pages(8, spread: FlipBookSpread.auto), size: wide);
    await t.tap(button('Zoom in'));
    await t.pumpAndSettle();
    controller.goTo(5, animate: false);
    await t.binding.setSurfaceSize(const Size(600, 1000));
    await t.pumpAndSettle();
    expect((controller.pageIndex, scaleOf(t)), (5, 1));
  });

  testWidgets('two pages from right to left stop at the edges of both', (
    t,
  ) async {
    await open(
      t,
      pagesOf(
        8,
        controller: controller,
        spread: FlipBookSpread.double,
        direction: TextDirection.rtl,
        onTurnStart: (e) => log.add('start ${e.to}'),
      ),
      size: wide,
    );
    await t.tap(button('Zoom in'));
    await t.pumpAndSettle();
    controller.next();
    await t.pumpAndSettle();
    expect((controller.pageIndex, scaleOf(t)), (1, 1));
    log.clear();
    await doubleTap(t, const Offset(600, 370));
    for (var i = 0; i < 4; i++) {
      await drag(t, const Offset(100, 400), const Offset(900, 0));
    }
    expect(bookRect(t).left, closeTo(0, 0.5));
    for (var i = 0; i < 4; i++) {
      await drag(t, const Offset(1100, 400), const Offset(-900, 0));
    }
    expect(bookRect(t).right, closeTo(1200, 0.5));
    expect(log, isEmpty);
  });

  testWidgets('turned off while a finger moves it, goes back at once', (
    t,
  ) async {
    await open(t, pages(8));
    await t.tap(button('Zoom in'));
    await t.pumpAndSettle();
    final g = await t.startGesture(const Offset(300, 500));
    await g.moveBy(const Offset(-40, 0));
    await open(t, pages(8, zoom: false));
    await t.pump();
    expect(scaleOf(t), 1);
    await g.moveBy(const Offset(-40, 0));
    await g.up();
    await drag(t, const Offset(560, 500), const Offset(-420, 0));
    expect((controller.pageIndex, scaleOf(t)), (1, 1));
  });

  testWidgets('removed in the middle of everything, leaves nothing running', (
    t,
  ) async {
    await open(t, pages(8));
    await t.tap(button('Zoom in'));
    await t.pump(const Duration(milliseconds: 50));
    final g = await t.startGesture(const Offset(300, 500));
    await t.pumpWidget(const SizedBox());
    await g.up();
    expect(t.binding.transientCallbackCount, 0);
  });

  group('images', () {
    late Map<String, Completer<ImageInfo>> asked;
    late List<FlipBookError> errors;
    late ui.Image picture;
    var taps = 0;
    setUpAll(() async => picture = await createTestImage(width: 4, height: 4));
    setUp(() {
      asked = {};
      errors = [];
      taps = 0;
      imageCache.clear();
      imageCache.clearLiveImages();
    });

    FlipBook book({FlipBookSpread spread = FlipBookSpread.single}) => FlipBook(
      controller: controller,
      spread: spread,
      initialPageIndex: 1,
      imageProvider: (url) => FakeImage(url, asked),
      onError: errors.add,
      onHotspotTap: (_) => taps++,
      book: {
        'format': 1,
        'title': 'Catalogue',
        'lang': 'en',
        'pages': [
          for (var i = 1; i <= 6; i++)
            {
              'id': 'p$i',
              'width': 1000,
              'height': 1400,
              'alt': 'Picture $i',
              'images': [
                {'width': 1080, 'src': '$i-1080'},
                {'width': 2160, 'src': '$i-2160', 'use': 'zoom'},
              ],
              'hotspots': [
                {
                  'id': 'low',
                  'x': 0,
                  'y': 0.5,
                  'w': 1,
                  'h': 0.5,
                  'label': 'Low $i',
                  'data': <String, Object>{},
                },
              ],
            },
        ],
      },
    );

    List<String> large() => [...asked.keys.where((k) => k.endsWith('2160'))];
    int shown(WidgetTester t) => t
        .widgetList<RawImage>(find.byType(RawImage))
        .where((w) => w.image != null)
        .length;

    testWidgets('the sharpest comes above 1.5 times, for one page', (t) async {
      final info = ImageInfo(image: picture);
      await open(t, book(spread: FlipBookSpread.double), size: wide);
      for (final image in asked.values) {
        image.complete(info.clone());
      }
      await t.pump();
      final normal = shown(t);
      expect(normal, greaterThan(1));
      const left = Offset(400, 370);
      await wheel(t, left, const Offset(0, -100), ctrl: true);
      expect(large(), isEmpty);
      await wheel(t, left, const Offset(0, -100), ctrl: true);
      await wheel(t, left, const Offset(0, -100), ctrl: true);
      expect(large(), ['2-2160']);
      // The normal one stays below until it arrives, and after.
      expect(shown(t), normal);
      asked['2-2160']!.complete(info.clone());
      await t.pump();
      await t.pump();
      expect(shown(t), normal + 1);
      // To the page on the right.
      await wheel(t, left, const Offset(900, 0));
      expect(large(), ['2-2160', '3-2160']);
      expect(shown(t), normal);
      expect(imageCache.containsKey(FakeImage('2-2160', asked)), isFalse);
      asked['3-2160']!.complete(info.clone());
      await t.pump();
      await t.pump();
      expect(shown(t), normal + 1);
      await t.tap(button('Zoom out'));
      await t.pumpAndSettle();
      expect(shown(t), normal);
      expect(imageCache.containsKey(FakeImage('3-2160', asked)), isFalse);
      expect(errors, isEmpty);
    });

    testWidgets('one that fails is told, and the normal one stays', (t) async {
      await open(t, book());
      asked['2-1080']!.complete(ImageInfo(image: picture.clone()));
      await t.tap(button('Zoom in'));
      await t.pumpAndSettle();
      asked['2-2160']!.completeError(StateError('404'));
      await t.pumpAndSettle();
      expect(errors.single.pageIndex, 1);
      expect(shown(t), 1);
      // Nobody waits for this one any more.
      controller.next();
      await t.pumpAndSettle();
      await t.tap(button('Zoom in'));
      await t.pumpAndSettle();
      await t.tap(button('Zoom out'));
      await t.pumpAndSettle();
      asked['3-2160']!.completeError(StateError('404'));
      await t.pumpAndSettle();
      expect(errors, hasLength(1));
      expect(t.takeException(), isNull);
      // And one that arrives late does not stay in the memory.
      controller.next();
      await t.pumpAndSettle();
      await t.tap(button('Zoom in'));
      await t.pumpAndSettle();
      await t.tap(button('Zoom out'));
      await t.pumpAndSettle();
      asked['4-2160']!.complete(ImageInfo(image: picture.clone()));
      await t.pumpAndSettle();
      expect(imageCache.containsKey(FakeImage('4-2160', asked)), isFalse);
    });

    testWidgets('hotspots answer at once, and a double tap there is two', (
      t,
    ) async {
      final r = await open(t, book());
      final spot = r.center + Offset(0, r.height / 4);
      await t.tapAt(spot);
      expect(taps, 1);
      await t.tapAt(spot);
      await t.pumpAndSettle();
      expect((taps, scaleOf(t)), (2, 1));
      await t.tap(button('Zoom in'));
      await t.pumpAndSettle();
      await t.tapAt(const Offset(300, 800));
      expect(taps, 3);
      // A pinch over it is not a tap.
      await pinch(
        t,
        (const Offset(250, 700), const Offset(240, 700)),
        (const Offset(350, 700), const Offset(360, 700)),
      );
      expect(taps, 3);
    });
  });
}
