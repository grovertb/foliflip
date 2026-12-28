import 'package:flutter/widgets.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:foliflip/foliflip.dart';

import 'support.dart';

void main() {
  final again = find.text('Try again').hitTestable();

  testWidgets('a page that waits shows its number, and tries again', (t) async {
    final wanted = <int>[];
    final errors = <FlipBookError>[];
    final failed = ValueNotifier<Object?>(null);
    final controller = FlipBookController();
    addTearDown(controller.dispose);
    addTearDown(failed.dispose);
    await open(
      t,
      FlipBook(
        controller: controller,
        pageCount: 5,
        spread: FlipBookSpread.single,
        renderPage: (_, i) => ValueListenableBuilder(
          valueListenable: failed,
          builder: (_, error, _) => PageWaiting(
            pageIndex: i,
            error: error,
            onWanted: () => wanted.add(i),
          ),
        ),
        onError: errors.add,
      ),
    );
    expect(find.text('1'), findsOneWidget);
    expect(again, findsNothing);
    // Not its neighbour, that is mounted too.
    expect(wanted, [0]);
    controller.next(animate: false);
    await t.pumpAndSettle();
    expect(wanted, [0, 1]);

    failed.value = 'offline';
    await t.pumpAndSettle();
    expect(errors.map((e) => e.pageIndex), unorderedEquals([0, 1, 2]));
    expect(errors.first.error, 'offline');
    await t.tap(again);
    expect(wanted, [0, 1, 1]);
    controller.next(animate: false);
    await t.pumpAndSettle();
    expect(wanted.last, 2);
    // The new neighbour also tells its error, and nobody tells it twice.
    expect(errors.map((e) => e.pageIndex), unorderedEquals([0, 1, 2, 3]));
  });

  testWidgets('a page can build again when it is wanted', (t) async {
    var loading = 0;
    await open(
      t,
      FlipBook(
        pageCount: 5,
        spread: FlipBookSpread.single,
        renderPage: (_, i) => StatefulBuilder(
          builder: (_, setState) => PageWaiting(
            pageIndex: i,
            onWanted: () => setState(() => loading++),
          ),
        ),
      ),
    );
    expect(t.takeException(), isNull);
    expect(loading, 1);
  });

  testWidgets('renderZoom covers the page in the middle while it is enlarged', (
    t,
  ) async {
    alive.clear();
    final semantics = t.ensureSemantics();
    final zoom = find.text('Sharp 1', skipOffstage: false);
    await open(
      t,
      FlipBook(
        pageCount: 5,
        initialPageIndex: 1,
        spread: FlipBookSpread.single,
        renderPage: (_, i) => LivePage(i),
        renderZoom: (_, i) => Center(child: Text('Sharp $i')),
      ),
    );
    expect(find.textContaining('Sharp'), findsNothing);
    await t.tap(find.bySemanticsLabel('Zoom in'));
    await t.pumpAndSettle();
    expect(zoom, findsOneWidget);
    expect(find.textContaining('Sharp'), findsOneWidget);
    // The page below is the one that answers.
    expect(find.semantics.byLabel('Sharp 1'), findsNothing);
    await t.tap(find.text('Tap 1: 0'));
    await t.pump(const Duration(milliseconds: 400));
    expect(find.text('Tap 1: 1'), findsOneWidget);
    await t.tap(find.bySemanticsLabel('Zoom out'));
    await t.pumpAndSettle();
    expect(zoom, findsNothing);
    expect(find.text('Tap 1: 1'), findsOneWidget);
    semantics.dispose();
  });
}
