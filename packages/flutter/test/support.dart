import 'dart:async';

import 'package:flutter/foundation.dart';
import 'package:flutter/widgets.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:foliflip/foliflip.dart';
import 'package:foliflip/src/paint.dart';
import 'package:foliflip/src/viewer.dart';

const aspect = 1080 / 1512;

/// Records what is asked for, and answers when the test says so.
class FakeImage extends ImageProvider<FakeImage> {
  const FakeImage(this.url, this.asked);
  final String url;
  final Map<String, Completer<ImageInfo>> asked;

  @override
  Future<FakeImage> obtainKey(ImageConfiguration configuration) =>
      SynchronousFuture(this);
  @override
  ImageStreamCompleter loadImage(FakeImage key, ImageDecoderCallback decode) =>
      OneFrameImageStreamCompleter((asked[url] ??= Completer()).future);
  @override
  bool operator ==(Object other) => other is FakeImage && other.url == url;
  @override
  int get hashCode => url.hashCode;
}

/// A page with a button that keeps its own count.
class LivePage extends StatefulWidget {
  const LivePage(this.index, {super.key});
  final int index;
  @override
  State<LivePage> createState() => _LivePageState();
}

/// How many times any page was built, and which ones are mounted.
int builds = 0;
final alive = <int>{};

class _LivePageState extends State<LivePage> {
  int taps = 0;

  @override
  void initState() {
    super.initState();
    alive.add(widget.index);
  }

  @override
  void dispose() {
    alive.remove(widget.index);
    super.dispose();
  }

  @override
  Widget build(BuildContext context) {
    builds++;
    return Center(
      child: GestureDetector(
        onTap: () => setState(() => taps++),
        child: Text('Tap ${widget.index}: $taps'),
      ),
    );
  }
}

/// Opens a viewer that fills the screen and returns the area of the book.
Future<Rect> open(
  WidgetTester t,
  FlipBook book, {
  Size size = const Size(600, 1000),
  bool reduced = false,
}) async {
  await t.binding.setSurfaceSize(size);
  addTearDown(() => t.binding.setSurfaceSize(null));
  await t.pumpWidget(
    WidgetsApp(
      color: const Color(0xFFFFFFFF),
      builder: (context, _) => MediaQuery(
        data: MediaQuery.of(context).copyWith(disableAnimations: reduced),
        child: FocusScope(autofocus: true, child: book),
      ),
    ),
  );
  return bookRect(t);
}

Finder get _shade => find.byWidgetPredicate(
  (w) => w is CustomPaint && w.painter is FoldShade,
  skipOffstage: false,
);

Viewer viewerOf(WidgetTester t) =>
    (t.widget<CustomPaint>(_shade.first).painter! as FoldShade).viewer;

Rect bookRect(WidgetTester t) => t.getRect(
  find
      .ancestor(of: _shade.first, matching: find.byType(RawGestureDetector))
      .first,
);

FlipBook pagesOf(
  int count, {
  Key? key,
  FlipBookController? controller,
  FlipBookSpread spread = FlipBookSpread.single,
  TextDirection? direction,
  bool? cover,
  bool drag = true,
  bool tapToTurn = false,
  bool zoom = true,
  bool controls = true,
  int initialPageIndex = 0,
  FlipBookMotion motion = FlipBookMotion.auto,
  Widget Function(BuildContext, int)? renderPage,
  void Function(PageChange)? onPageChange,
  void Function(TurnStart)? onTurnStart,
  void Function(TurnEnd)? onTurnEnd,
}) => FlipBook(
  key: key,
  controller: controller,
  pageCount: count,
  pageAspectRatio: aspect,
  renderPage: renderPage ?? (_, i) => LivePage(i),
  spread: spread,
  direction: direction,
  cover: cover,
  drag: drag,
  tapToTurn: tapToTurn,
  zoom: zoom,
  controls: controls,
  initialPageIndex: initialPageIndex,
  motion: motion,
  onPageChange: onPageChange,
  onTurnStart: onTurnStart,
  onTurnEnd: onTurnEnd,
);

/// A slow drag, with a rest before letting go.
Future<void> drag(WidgetTester t, Offset from, Offset by) async {
  final g = await t.startGesture(from);
  for (var i = 0; i < 10; i++) {
    await g.moveBy(by / 10);
    await t.pump(const Duration(milliseconds: 16));
  }
  await t.pump(const Duration(milliseconds: 200));
  await g.up();
  await t.pumpAndSettle();
}

/// A quick one. Without the times there would be no velocity.
Future<void> swipe(WidgetTester t, Offset from, double dx) async {
  final g = await t.startGesture(from);
  for (var i = 0; i < 5; i++) {
    await g.moveBy(
      Offset(dx / 5, 0),
      timeStamp: Duration(milliseconds: 16 * (i + 1)),
    );
    await t.pump(const Duration(milliseconds: 16));
  }
  await g.up(timeStamp: const Duration(milliseconds: 90));
  for (var i = 0; i < 7; i++) {
    await t.pump(const Duration(milliseconds: 16));
  }
}
