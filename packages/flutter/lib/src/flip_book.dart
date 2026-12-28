import 'dart:async';
import 'dart:math' as math;

import 'package:flutter/gestures.dart';
import 'package:flutter/scheduler.dart';
import 'package:flutter/semantics.dart';
import 'package:flutter/services.dart';
import 'package:flutter/widgets.dart';

import 'book.dart';
import 'drag.dart';
import 'image_page.dart';
import 'options.dart';
import 'paint.dart';
import 'tappable.dart';
import 'viewer.dart';
import 'waiting.dart';
import 'zoom.dart';

const _ink = Color(0xFF1D1D1B);
const _paper = Color(0xFFFDFCF8);

/// Turns the pages of a [FlipBook] from outside, and tells which one is open.
///
/// Its listeners run when the page changes. While no viewer uses it, the
/// methods do nothing. Call [dispose] when it is no longer needed.
class FlipBookController extends ChangeNotifier {
  /// Creates a controller for one viewer.
  FlipBookController();

  _FlipBookState? _state;

  /// The last page asked for or, after a gesture or a button, the first
  /// visible one. Starts at 0.
  int get pageIndex => _state?._viewer.index ?? 0;

  /// One index, or two in a pair.
  List<int> get visiblePages => _state?._viewer.visiblePages ?? const [];

  /// Turns forward.
  void next({bool animate = true}) =>
      _state?._viewer.advance(1, animate: animate);

  /// Turns back.
  void prev({bool animate = true}) =>
      _state?._viewer.advance(-1, animate: animate);

  /// Goes to a page, which starts at 0. Past the ends, goes to the last or the
  /// first one.
  void goTo(int pageIndex, {bool animate = true}) =>
      _state?._viewer.goTo(pageIndex, animate: animate);

  void _changed() => notifyListeners();

  @override
  void dispose() {
    _state = null;
    super.dispose();
  }
}

/// A book whose pages turn with the finger.
///
/// Give it a [book], or [pageCount] and [renderPage]. It fills the space it
/// gets, which must have a limit in both directions.
class FlipBook extends StatefulWidget {
  /// Creates the viewer.
  const FlipBook({
    super.key,
    this.controller,
    this.book,
    this.baseUrl = '',
    this.imageProvider,
    this.pageCount,
    this.pageAspectRatio = 0.7071,
    this.renderPage,
    this.renderZoom,
    this.initialPageIndex = 0,
    this.spread = FlipBookSpread.auto,
    this.direction,
    this.cover,
    this.drag = true,
    this.tapToTurn = false,
    this.zoom = true,
    this.motion = FlipBookMotion.auto,
    this.controls = true,
    this.labels = const FlipBookLabels(),
    this.onPageChange,
    this.onHotspotTap,
    this.onTurnStart,
    this.onTurnEnd,
    this.onError,
  }) : assert(
         book != null || (pageCount != null && renderPage != null),
         'FlipBook needs a book, or pageCount and renderPage',
       ),
       assert(pageCount == null || pageCount >= 0),
       assert(pageAspectRatio > 0 && pageAspectRatio < double.infinity);

  /// Turns the pages from outside.
  final FlipBookController? controller;

  /// The decoded JSON of a book, or the [Book] that [parseBook] returns.
  ///
  /// Anything else, or a JSON with a mistake, throws a [BookError] when the
  /// viewer is built. To handle it, call [parseBook] before and give its
  /// result, which is not checked again.
  final Object? book;

  /// Address of that JSON: its images and links are relative to it.
  final String baseUrl;

  /// Loads an image of the [book] from its complete address, for example with
  /// a package that keeps them on disk. Default: [NetworkImage].
  final ImageProvider Function(String url)? imageProvider;

  /// How many pages there are, without a [book].
  final int? pageCount;

  /// Width divided by height, without a [book]. A book uses the one of its
  /// first page.
  final double pageAspectRatio;

  /// Builds a page, without a [book]. The open pages and their neighbours
  /// stay mounted; the others lose their state.
  final Widget Function(BuildContext context, int pageIndex)? renderPage;

  /// Builds a sharper picture over the page in the middle, without a [book],
  /// while it is enlarged more than 1.5 times. It leaves afterwards.
  ///
  /// It is only seen: touches and screen readers find the page below. Live
  /// pages do not need it.
  final Widget Function(BuildContext context, int pageIndex)? renderZoom;

  /// Starts at 0. Only read when the viewer is created.
  final int initialPageIndex;

  /// One page or two.
  final FlipBookSpread spread;

  /// Reading direction. Default: the one of the book, or left to right.
  final TextDirection? direction;

  /// The first page stands alone, as the cover of a book. Default: what the
  /// book says, or true.
  final bool? cover;

  /// Turns the page with the finger or the mouse.
  final bool drag;

  /// Turns the page with a tap on it. Off, because pages can have buttons.
  final bool tapToTurn;

  /// Enlarges the book up to 4 times: pinch, double tap, two buttons, keyboard
  /// and Ctrl with the wheel. With [tapToTurn] a double tap does not zoom.
  final bool zoom;

  /// Folds the pages or fades them.
  final FlipBookMotion motion;

  /// Shows the page number and the buttons: previous, next and zoom.
  final bool controls;

  /// Texts of the viewer.
  final FlipBookLabels labels;

  /// The open page changed. Not called for the first one.
  final void Function(PageChange event)? onPageChange;

  /// A place of the [book] was tapped. The app opens its link, if any.
  final void Function(HotspotTap tap)? onHotspotTap;

  /// A sheet begins to turn.
  final void Function(TurnStart event)? onTurnStart;

  /// A sheet landed, on the other side or back where it was.
  final void Function(TurnEnd event)? onTurnEnd;

  /// An image of the [book] could not be loaded, or a [PageWaiting] got an
  /// error.
  final void Function(FlipBookError event)? onError;

  @override
  State<FlipBook> createState() => _FlipBookState();
}

class _FlipBookState extends State<FlipBook> with TickerProviderStateMixin {
  final _focus = FocusNode(debugLabel: 'FlipBook');
  late final Viewer _viewer;
  late final Zoom _zoom;
  late final _fade = AnimationController(
    vsync: this,
    value: 1,
    duration: const Duration(milliseconds: 200),
    animationBehavior: AnimationBehavior.preserve,
  );
  Book? _book;
  BookError? _problem;

  /// The open pages, for the ones that failed to load.
  late final _open = ValueNotifier(_viewer.visiblePages);

  /// The content of the mounted pages. The same widget again is not rebuilt.
  final _contents = <int, Widget>{};

  /// The focus came from a finger or the mouse, so it needs no ring.
  bool _pointed = false;

  /// The Tab key is moving the focus.
  bool _tabbed = false;

  /// The page number a screen reader knows.
  String? _known;

  /// The one it must read now, where it cannot be told directly.
  String? _live;
  Timer? _quiet;

  /// The one it read by itself, when the page number was adjusted.
  String? _heard;

  int get _count => _book?.pages.length ?? widget.pageCount ?? 0;
  bool get _rtl => (widget.direction ?? _book?.direction) == TextDirection.rtl;
  bool get _cover => widget.cover ?? _book?.cover ?? true;
  double get _ratio => _book == null
      ? widget.pageAspectRatio
      : _book!.pages.first.width / _book!.pages.first.height;

  bool get _reduced => switch (widget.motion) {
    FlipBookMotion.full => false,
    FlipBookMotion.reduced => true,
    // iOS reports its setting only in the second one.
    FlipBookMotion.auto =>
      (context
                  .getInheritedWidgetOfExactType<MediaQuery>()
                  ?.data
                  .disableAnimations ??
              false) ||
          WidgetsBinding
              .instance
              .platformDispatcher
              .accessibilityFeatures
              .reduceMotion,
  };

  @override
  void initState() {
    super.initState();
    _parse();
    _viewer = Viewer(
      this,
      initialPageIndex: widget.initialPageIndex,
      count: _count,
      rtl: _rtl,
      cover: _cover,
      reduced: () => _reduced,
      onArrange: () => _outsideBuild(() {
        _keepFocus();
        setState(() {});
      }),
      onFade: () => _fade.forward(from: 0.2),
      onPageChange: (event) => _outsideBuild(() {
        _open.value = event.visiblePages;
        _announce(_label(event.visiblePages));
        widget.controller?._changed();
        widget.onPageChange?.call(event);
      }),
      onTurnStart: (event) =>
          _outsideBuild(() => widget.onTurnStart?.call(event)),
      onTurnEnd: (event) {
        // The page that was read did not come.
        if (!event.completed) _heard = null;
        _outsideBuild(() => widget.onTurnEnd?.call(event));
      },
    );
    _zoom = Zoom(
      this,
      _viewer,
      reduced: () => _reduced,
      outsideBuild: _outsideBuild,
    );
    widget.controller?._state = this;
    _focus.addListener(_focusChanged);
    FocusManager.instance.addListener(_showFocused);
  }

  @override
  void didUpdateWidget(FlipBook old) {
    super.didUpdateWidget(old);
    if (widget.controller != old.controller) {
      if (old.controller?._state == this) old.controller?._state = null;
      widget.controller?._state = this;
    }
    if (!identical(widget.book, old.book)) _parse();
    _contents.clear();
    if (_count != _viewer.count ||
        _rtl != _viewer.rtl ||
        _cover != _viewer.cover) {
      _viewer.change(() {
        _viewer
          ..count = _count
          ..rtl = _rtl
          ..cover = _cover;
      });
    }
    if (!widget.drag && old.drag) _viewer.cancel();
    if (!widget.zoom && old.zoom) _zoom.reset();
  }

  @override
  void dispose() {
    if (widget.controller?._state == this) widget.controller?._state = null;
    _quiet?.cancel();
    FocusManager.instance.removeListener(_showFocused);
    _zoom.dispose();
    _viewer.dispose();
    _open.dispose();
    _fade.dispose();
    _focus.dispose();
    super.dispose();
  }

  void _parse() {
    _book = null;
    _problem = null;
    final book = widget.book;
    if (book == null) return;
    try {
      _book = book is Book ? book : parseBook(book);
    } on BookError catch (error) {
      // Thrown again in build, so that it only replaces this widget.
      _problem = error;
    }
  }

  /// A new size lands the sheet during the build, when nobody can rebuild.
  void _outsideBuild(VoidCallback run) {
    final scheduler = SchedulerBinding.instance;
    if (scheduler.schedulerPhase != SchedulerPhase.persistentCallbacks) {
      return run();
    }
    scheduler.addPostFrameCallback((_) {
      if (mounted) run();
    });
  }

  /// Tells the screen reader the new page number.
  void _announce(String text) {
    if (text == _known) return;
    final heard = text == _heard;
    _known = text;
    _heard = null;
    // Android wants a live region instead of an announcement.
    if (!(MediaQuery.maybeSupportsAnnounceOf(context) ?? false)) {
      _quiet?.cancel();
      // Once read, it goes away: it would be a second stop on the page number.
      _quiet = Timer(const Duration(seconds: 1), () {
        setState(() => _live = null);
      });
      return setState(() => _live = heard ? null : text);
    }
    if (heard) return;
    // After the new pages reach the screen reader, which would cut it short.
    SchedulerBinding.instance.addPostFrameCallback((_) {
      if (!mounted || text != _known) return;
      SemanticsService.sendAnnouncement(
        View.of(context),
        text,
        Directionality.of(context),
      ).ignore();
    });
  }

  /// Turns the page from the page number. The screen reader reads its new value
  /// at once.
  void _adjust(int step) {
    _heard = _label(_viewer.pagesOf(_viewer.pos + step));
    _viewer.advance(step);
  }

  void _focusChanged() {
    if (!_focus.hasFocus) _pointed = false;
    _outsideBuild(() => setState(() {}));
  }

  /// Moves the focus to the book before the page that has it is hidden.
  void _keepFocus() {
    if (!_focus.hasFocus || _focus.hasPrimaryFocus) return;
    final page = FocusManager.instance.primaryFocus?.context
        ?.findAncestorWidgetOfExactType<_Page>();
    if (page != null && !_viewer.visiblePages.contains(page.index)) {
      _focus.requestFocus();
    }
  }

  RenderBox get _box => context.findRenderObject()! as RenderBox;

  /// Middle of what has the focus inside a page, from the corner of the viewer.
  Offset? get _focusedPoint {
    final node = FocusManager.instance.primaryFocus;
    if (!_focus.hasFocus ||
        node?.context?.findAncestorWidgetOfExactType<_Page>() == null) {
      return null;
    }
    return _box.globalToLocal(node!.rect.center);
  }

  /// With the keyboard, what has the focus must be in sight.
  void _showFocused() {
    if (!_tabbed) return;
    _tabbed = false;
    if (!_zoom.movable) return;
    if (_focusedPoint case final point?) _zoom.center(point);
  }

  bool _zoomKey(LogicalKeyboardKey key) {
    switch (key) {
      // Around what has the focus, so that it stays in sight.
      case LogicalKeyboardKey.add ||
          LogicalKeyboardKey.equal ||
          LogicalKeyboardKey.numpadAdd:
        _zoom.by(1.5, _focusedPoint);
      case LogicalKeyboardKey.minus || LogicalKeyboardKey.numpadSubtract:
        _zoom.by(1 / 1.5, _focusedPoint);
      case _ when HardwareKeyboard.instance.isShiftPressed:
        return false;
      case LogicalKeyboardKey.escape when _zoom.enlarged || _zoom.movable:
        _zoom.to(1);
      case _ when !_zoom.movable:
        return false;
      case LogicalKeyboardKey.arrowLeft:
        _zoom.move(0.3, 0);
      case LogicalKeyboardKey.arrowRight:
        _zoom.move(-0.3, 0);
      case LogicalKeyboardKey.arrowUp:
        _zoom.move(0, 0.3);
      case LogicalKeyboardKey.arrowDown:
        _zoom.move(0, -0.3);
      default:
        return false;
    }
    return true;
  }

  KeyEventResult _onKey(FocusNode node, KeyEvent event) {
    final keyboard = HardwareKeyboard.instance;
    if (event is KeyUpEvent ||
        keyboard.isAltPressed ||
        keyboard.isControlPressed ||
        keyboard.isMetaPressed) {
      return KeyEventResult.ignored;
    }
    _tabbed = event.logicalKey == LogicalKeyboardKey.tab;
    // A text field needs these keys for itself.
    final focused = FocusManager.instance.primaryFocus?.context;
    if (focused?.findAncestorWidgetOfExactType<EditableText>() != null) {
      return KeyEventResult.ignored;
    }
    final key = event.logicalKey;
    if (widget.zoom && _zoomKey(key)) {
      if (_pointed) setState(() => _pointed = false);
      return KeyEventResult.handled;
    }
    if (keyboard.isShiftPressed) return KeyEventResult.ignored;
    final step = switch (key) {
      LogicalKeyboardKey.arrowRight => _viewer.side,
      LogicalKeyboardKey.arrowLeft => -_viewer.side,
      LogicalKeyboardKey.pageDown => 1,
      LogicalKeyboardKey.pageUp => -1,
      _ => 0,
    };
    final edge = switch (key) {
      LogicalKeyboardKey.home => 0,
      LogicalKeyboardKey.end => _viewer.count - 1,
      _ => null,
    };
    if (step == 0 && edge == null) return KeyEventResult.ignored;
    if (_pointed) setState(() => _pointed = false);
    // One page at a time while the key is held.
    if (event is KeyRepeatEvent && _viewer.turn != null) {
      return KeyEventResult.handled;
    }
    if (edge != null) {
      _viewer.goTo(edge);
    } else {
      _viewer.advance(step);
    }
    return KeyEventResult.handled;
  }

  void _failed(Object error, int pageIndex) => _outsideBuild(() {
    if (widget.onError case final report?) {
      report(FlipBookError(error: error, pageIndex: pageIndex));
    } else {
      FlutterError.reportError(
        FlutterErrorDetails(
          exception: error,
          library: 'foliflip',
          context: ErrorDescription('loading page $pageIndex'),
        ),
      );
    }
  });

  void _tapped(Book book, Hotspot hotspot, int pageIndex) {
    final href = hotspot.href;
    final jump = href != null && href.startsWith('#');
    widget.onHotspotTap?.call(
      HotspotTap(
        hotspot: hotspot,
        pageIndex: pageIndex,
        href: href == null || jump ? null : resolveUrl(href, widget.baseUrl),
      ),
    );
    if (jump && mounted) {
      _viewer.goTo(book.pages.indexWhere((p) => p.id == href.substring(1)));
    }
  }

  Widget _content(int i) {
    final book = _book;
    if (book == null) {
      return PageScope(
        open: _open,
        retry: widget.labels.retry,
        onError: _failed,
        child: Stack(
          fit: StackFit.expand,
          children: [
            Builder(builder: (context) => widget.renderPage!(context, i)),
            if (widget.renderZoom case final zoom?)
              IgnorePointer(
                child: ExcludeSemantics(
                  child: ValueListenableBuilder(
                    valueListenable: _zoom.sharp,
                    builder: (context, sharp, _) =>
                        sharp == i ? zoom(context, i) : const SizedBox.expand(),
                  ),
                ),
              ),
          ],
        ),
      );
    }
    return ImagePage(
      // From another address the images start again, also after an error.
      key: ValueKey((book.pages[i], widget.baseUrl)),
      page: book.pages[i],
      sheetRatio: _ratio,
      index: i,
      sharp: _zoom.sharp,
      open: _open,
      retry: widget.labels.retry,
      image: (src) {
        final url = resolveUrl(src, widget.baseUrl);
        return widget.imageProvider?.call(url) ?? NetworkImage(url);
      },
      onError: (error) => _failed(error, i),
      onHotspot: (hotspot) => _tapped(book, hotspot, i),
      locale: _locale,
    );
  }

  /// The app never gets an empty list to write a page number.
  String _label(List<int> pages) => pages.isEmpty
      ? ''
      : widget.labels.pages([for (final i in pages) i + 1], _viewer.count);

  Locale? get _locale {
    final parts = _book?.lang?.split('-');
    // Locale fails without a language, and the book accepts any text.
    return parts == null || parts.first.isEmpty
        ? null
        : Locale(parts.first, parts.length == 2 ? parts[1] : null);
  }

  /// The title is in the language of the book, and the other texts in the one
  /// of the app.
  AttributedString get _name {
    final title = widget.labels.book == null ? _book?.title : null;
    final locale = _locale;
    return AttributedString(
      title ?? widget.labels.book ?? 'Book',
      attributes: [
        if (title != null && locale != null)
          LocaleStringAttribute(
            range: TextRange(start: 0, end: title.length),
            locale: locale,
          ),
      ],
    );
  }

  @override
  Widget build(BuildContext context) {
    if (_problem case final problem?) throw problem;
    return Focus(
      focusNode: _focus,
      includeSemantics: false,
      onKeyEvent: _onKey,
      child: Semantics(
        container: true,
        explicitChildNodes: true,
        attributedLabel: _name,
        child: FocusRing(
          shown:
              _focus.hasPrimaryFocus &&
              !_pointed &&
              FocusManager.instance.highlightMode ==
                  FocusHighlightMode.traditional,
          child: LayoutBuilder(builder: _layout),
        ),
      ),
    );
  }

  Widget _layout(BuildContext context, BoxConstraints box) {
    assert(
      box.biggest.isFinite,
      'FlipBook needs a limit in both directions: put it inside a SizedBox or '
      'an Expanded',
    );
    final style = DefaultTextStyle.of(context).style;
    // Known before the pages are measured, also with large text.
    final line = MediaQuery.textScalerOf(context).scale(style.fontSize ?? 14);
    final bar = widget.controls ? math.max(60.0, line * 1.5 + 16) : 0.0;
    // The margin leaves the back gesture of the system alone.
    final width = box.maxWidth - 48;
    final height = box.maxHeight - bar - 16;
    if (width > 0 && height > 0) {
      final wide = box.maxWidth - 24;
      final pair =
          widget.spread == FlipBookSpread.double ||
          (widget.spread == FlipBookSpread.auto &&
              wide >= 700 &&
              wide / height > _ratio * 1.35);
      final w = math.max(
        1.0,
        math.min(width / (pair ? 2 : 1), height * _ratio).floorToDouble(),
      );
      if (_viewer.pair && !pair) _viewer.index = _zoom.keep ?? _viewer.index;
      _viewer.resize(w, math.max(1, (w / _ratio).roundToDouble()), pair: pair);
      _zoom.layout(Size(box.maxWidth, box.maxHeight - bar));
    }
    _known ??= _label(_viewer.visiblePages);
    return Column(
      children: [
        Expanded(
          child: _stage(
            Stack(
              children: [
                Positioned.fill(
                  child: AnimatedBuilder(
                    animation: _zoom,
                    builder: (_, child) =>
                        Transform(transform: _zoom.matrix, child: child),
                    child: Center(child: _pages()),
                  ),
                ),
                if (!widget.controls && _count > 0)
                  Positioned(
                    left: 0,
                    right: 0,
                    bottom: 0,
                    height: 8,
                    child: _status(const SizedBox.expand()),
                  ),
              ],
            ),
          ),
        ),
        if (widget.controls)
          SizedBox(
            height: bar,
            child: _count > 0 ? _bar(style.color ?? _ink) : null,
          ),
      ],
    );
  }

  /// What takes the gestures of the zoom, also beside the book.
  Widget _stage(Widget child) => Listener(
    onPointerSignal: widget.zoom ? _onSignal : null,
    child: RawGestureDetector(
      // What is behind the margins still gets its touches.
      behavior: HitTestBehavior.translucent,
      excludeFromSemantics: true,
      gestures: {
        if (widget.zoom)
          ZoomGesture: GestureRecognizerFactoryWithHandlers<ZoomGesture>(
            () => ZoomGesture(_zoom),
            (zoom) => zoom
              ..doubleTap = !widget.tapToTurn
              ..gestureSettings = MediaQuery.maybeGestureSettingsOf(context),
          ),
      },
      child: ClipRect(
        clipper: _StageClip(_viewer, _zoom),
        // The Tab key goes by place, and an enlarged page reaches below the
        // buttons.
        child: FocusTraversalGroup(child: child),
      ),
    ),
  );

  void _onSignal(PointerSignalEvent event) {
    if (_zoom.fingers.isNotEmpty) return;
    final at = event.localPosition;
    final VoidCallback act;
    if (event is PointerScaleEvent) {
      act = () => _zoom.scaleAt(at, event.scale);
    } else if (event is PointerScrollEvent) {
      if (HardwareKeyboard.instance.isControlPressed) {
        final by = event.scrollDelta.dy.clamp(-25, 25);
        act = () => _zoom.scaleAt(at, math.exp(-by * 0.01));
      } else if (_zoom.enlarged || _zoom.movable) {
        act = () => _zoom.scroll(event.scrollDelta);
      } else {
        return;
      }
    } else {
      return;
    }
    // Otherwise a list around the book would scroll too.
    GestureBinding.instance.pointerSignalResolver.register(event, (_) => act());
  }

  Widget _pages() {
    final v = _viewer;
    final g = v.turn;
    final mounted = v.mounted;
    _contents.removeWhere((i, _) => !mounted.contains(i));
    final visible = v.visiblePages;

    Widget page(int i, Role role) => Positioned(
      key: ValueKey(i),
      left: v.pair && v.isRight(i) && role != Role.back ? v.w : 0,
      top: 0,
      width: v.w,
      height: v.h,
      // The back of the sheet is the real next page, so every page has the same
      // structure whatever it does. Otherwise it would lose its state.
      child: AnimatedBuilder(
        animation: role == Role.back ? v : kAlwaysDismissedAnimation,
        builder: (_, child) => Transform(
          transform: role == Role.back ? backMatrix(v) : Matrix4.identity(),
          child: child,
        ),
        child: ClipPath(
          clipper: FoldClip(v, role),
          child: RepaintBoundary(
            child: _Page(
              index: i,
              label: _label([i]),
              open: visible.contains(i),
              right: v.isRight(i),
              child: _contents[i] ??= _content(i),
            ),
          ),
        ),
      ),
    );

    final shown = g == null ? visible : [?g.still, ?g.under];
    final hidden = mounted.where(
      (i) => !shown.contains(i) && i != g?.front && i != g?.back,
    );
    Widget shade({required bool over}) => Positioned.fill(
      key: ValueKey(over ? 'over' : 'under'),
      child: CustomPaint(painter: FoldShade(v, over: over)),
    );
    final book = IgnorePointer(
      // The buttons of a page answer only while the sheet lies still.
      ignoring: g != null,
      child: Stack(
        alignment: Alignment.topLeft,
        clipBehavior: Clip.none,
        children: [
          for (final i in hidden) page(i, Role.hidden),
          for (final i in shown) page(i, Role.still),
          shade(over: false),
          if (g != null) page(g.front, Role.front),
          if (g?.back case final back?) page(back, Role.back),
          if (!v.pair) _blankBack(),
          shade(over: true),
        ],
      ),
    );

    return SizedBox(
      width: v.bookWidth,
      height: v.h,
      child: Listener(
        onPointerDown: (_) {
          if (_focus.hasFocus) return;
          _pointed = true;
          _focus.requestFocus();
        },
        child: RawGestureDetector(
          // The pages ignore touches during a turn, but the sheet can still be
          // caught.
          behavior: HitTestBehavior.opaque,
          excludeFromSemantics: true,
          gestures: {
            if (widget.drag)
              PageDrag: GestureRecognizerFactoryWithHandlers<PageDrag>(
                () => PageDrag(v, _zoom),
                (_) {},
              ),
            if (widget.tapToTurn)
              TapGestureRecognizer:
                  GestureRecognizerFactoryWithHandlers<TapGestureRecognizer>(
                    TapGestureRecognizer.new,
                    (tap) => tap.onTapUp = (d) {
                      if (_zoom.movable) return;
                      // Not the local position: the book may have been enlarged
                      // when the finger came down.
                      final x = _box.globalToLocal(d.globalPosition).dx;
                      final right = x > v.shift + _box.size.width / 2;
                      v.advance(right ? v.side : -v.side);
                    },
                  ),
          },
          child: FadeTransition(
            opacity: _fade,
            child: AnimatedBuilder(
              animation: v,
              builder: (_, child) =>
                  Transform.translate(offset: Offset(v.shift, 0), child: child),
              child: book,
            ),
          ),
        ),
      ),
    );
  }

  /// Alone, the back of the sheet is opaque plain paper.
  Widget _blankBack() => Positioned(
    key: const ValueKey('paper'),
    left: 0,
    top: 0,
    width: _viewer.w,
    height: _viewer.h,
    child: AnimatedBuilder(
      animation: _viewer,
      builder: (_, child) => Transform(
        transform: backMatrix(_viewer),
        child: Opacity(opacity: _viewer.fade, child: child),
      ),
      child: ClipPath(
        clipper: FoldClip(_viewer, Role.back),
        child: const RepaintBoundary(child: ColoredBox(color: _paper)),
      ),
    ),
  );

  Widget _bar(Color color) {
    final direction = _rtl ? TextDirection.rtl : TextDirection.ltr;
    return Directionality(
      textDirection: direction,
      // Without this, a screen reader starts at the left in every book.
      child: Semantics(
        container: true,
        explicitChildNodes: true,
        textDirection: direction,
        child: Row(
          mainAxisAlignment: MainAxisAlignment.center,
          children: [
            if (widget.zoom) _zoomButton(-1, color),
            _turnButton(widget.labels.previous, -1, color),
            const SizedBox(width: 12),
            Flexible(
              child: ConstrainedBox(
                // As tall as the buttons, for a finger that explores.
                constraints: const BoxConstraints(minWidth: 150, minHeight: 44),
                child: _status(
                  Center(
                    widthFactor: 1,
                    heightFactor: 1,
                    child: FittedBox(
                      fit: BoxFit.scaleDown,
                      child: Text(
                        _label(_viewer.visiblePages),
                        style: TextStyle(
                          color: color,
                          fontFeatures: const [FontFeature.tabularFigures()],
                        ),
                      ),
                    ),
                  ),
                ),
              ),
            ),
            const SizedBox(width: 12),
            _turnButton(widget.labels.next, 1, color),
            if (widget.zoom) _zoomButton(1, color),
          ],
        ),
      ),
    );
  }

  Widget _turnButton(String label, int step, Color color) => _button(
    label,
    _Arrow(step * _viewer.side, color),
    enabled: _viewer.canGo(step),
    onTap: () => _viewer.advance(step),
  );

  Widget _zoomButton(int way, Color color) => ValueListenableBuilder(
    valueListenable: _zoom.aimed,
    builder: (_, _, _) => _button(
      way > 0 ? widget.labels.zoomIn : widget.labels.zoomOut,
      _Sign(color, plus: way > 0),
      enabled: way > 0 ? _zoom.canZoomIn : _zoom.canZoomOut,
      onTap: way > 0 ? _zoom.zoomIn : _zoom.zoomOut,
    ),
  );

  Widget _button(
    String label,
    CustomPainter icon, {
    required bool enabled,
    required VoidCallback onTap,
  }) => SizedBox.square(
    dimension: 44,
    child: Tappable(
      label: label,
      enabled: enabled,
      radius: 22,
      onTap: onTap,
      child: Opacity(
        opacity: enabled ? 1 : 0.35,
        child: CustomPaint(painter: icon),
      ),
    ),
  );

  /// The page number. It is what a screen reader adjusts to turn the page, and
  /// not the whole book, whose hotspots would be out of reach.
  Widget _status(Widget child) {
    final v = _viewer;
    final number = Semantics(
      container: true,
      slider: true,
      value: _label(v.visiblePages),
      increasedValue: v.canGo(1) ? _label(v.pagesOf(v.pos + 1)) : null,
      decreasedValue: v.canGo(-1) ? _label(v.pagesOf(v.pos - 1)) : null,
      onIncrease: v.canGo(1) ? () => _adjust(1) : null,
      onDecrease: v.canGo(-1) ? () => _adjust(-1) : null,
      child: ExcludeSemantics(child: child),
    );
    return Stack(
      fit: StackFit.passthrough,
      children: [
        // A live region is read when its label changes, and the page number has
        // a value instead. It is below, so that a finger finds the number.
        if (_live case final live?)
          Positioned.fill(
            child: Semantics(container: true, liveRegion: true, label: live),
          ),
        number,
      ],
    );
  }
}

/// The paper of a page and what a screen reader sees of it.
class _Page extends StatelessWidget {
  const _Page({
    required this.index,
    required this.label,
    required this.open,
    required this.right,
    required this.child,
  });

  final int index;
  final String label;
  final bool open;

  /// It lies on the right of the spine.
  final bool right;
  final Widget child;

  @override
  Widget build(BuildContext context) => ExcludeFocus(
    excluding: !open,
    child: ExcludeSemantics(
      excluding: !open,
      child: Semantics(
        container: true,
        explicitChildNodes: true,
        label: label,
        sortKey: OrdinalSortKey(index.toDouble()),
        // The button to try again goes away: a screen reader would lose its
        // place, so it goes to the name of the page.
        child: Builder(
          builder: (context) => NotificationListener<TryingAgain>(
            onNotification: (_) {
              context.findRenderObject()!.sendSemanticsEvent(
                const FocusSemanticEvent(),
              );
              return true;
            },
            child: DecoratedBox(
              position: DecorationPosition.foreground,
              // An edge for white pages, and the shade of the spine.
              decoration: BoxDecoration(
                border: Border.all(color: const Color(0x22000000), width: 0.5),
                gradient: LinearGradient(
                  begin: right ? Alignment.centerLeft : Alignment.centerRight,
                  end: right ? Alignment.centerRight : Alignment.centerLeft,
                  colors: const [Color(0x33000000), Color(0x00000000)],
                  stops: const [0, 0.07],
                ),
              ),
              child: ColoredBox(
                color: _paper,
                child: DefaultTextStyle.merge(
                  style: const TextStyle(color: _ink),
                  child: child,
                ),
              ),
            ),
          ),
        ),
      ),
    ),
  );
}

/// At normal size a sheet is cut at the sides of the book. Enlarged, the book
/// fills the stage.
class _StageClip extends CustomClipper<Rect> {
  _StageClip(this.viewer, this.zoom) : super(reclip: zoom);

  final Viewer viewer;
  final Zoom zoom;

  @override
  Rect getClip(Size size) => Rect.fromCenter(
    center: size.center(Offset.zero),
    width: zoom.enlarged ? size.width : viewer.bookWidth,
    height: size.height,
  );

  @override
  bool shouldReclip(_StageClip oldClipper) => true;
}

Paint _line(Color color) => Paint()
  ..style = PaintingStyle.stroke
  ..strokeWidth = 2
  ..strokeCap = StrokeCap.round
  ..strokeJoin = StrokeJoin.round
  ..color = color;

class _Sign extends CustomPainter {
  const _Sign(this.color, {required this.plus});

  final Color color;
  final bool plus;

  @override
  void paint(Canvas canvas, Size size) {
    final c = size.center(Offset.zero);
    const x = Offset(7, 0), y = Offset(0, 7);
    canvas.drawLine(c - x, c + x, _line(color));
    if (plus) canvas.drawLine(c - y, c + y, _line(color));
  }

  @override
  bool shouldRepaint(_Sign oldDelegate) =>
      plus != oldDelegate.plus || color != oldDelegate.color;
}

class _Arrow extends CustomPainter {
  const _Arrow(this.way, this.color);

  /// 1 points to the right, -1 to the left.
  final int way;
  final Color color;

  @override
  void paint(Canvas canvas, Size size) {
    final c = size.center(Offset.zero);
    canvas.drawPath(
      Path()
        ..moveTo(c.dx - 3.5 * way, c.dy - 7)
        ..lineTo(c.dx + 3.5 * way, c.dy)
        ..lineTo(c.dx - 3.5 * way, c.dy + 7),
      _line(color),
    );
  }

  @override
  bool shouldRepaint(_Arrow oldDelegate) =>
      way != oldDelegate.way || color != oldDelegate.color;
}
