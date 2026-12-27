import 'dart:async';
import 'dart:math' as math;

import 'package:flutter/gestures.dart';
import 'package:flutter/scheduler.dart';
import 'package:flutter/widgets.dart';

import 'viewer.dart';

// Same values as the web viewer.
const _max = 4.0;
const _double = 2.5; // what a double tap and the button give
const _sharp = 1.5; // from here on, the page gets its sharpest image
const _fling = 0.18; // seconds of velocity added when the finger lets go

/// Scale, and offset once enlarged: a point p of the stage is seen at
/// p * scale + offset.
typedef _View = (double, Offset);
const _View _normal = (1, Offset.zero);

/// How large the book is seen, and where. Listeners run on every frame, and
/// only move the layer of the book.
class Zoom extends ChangeNotifier {
  Zoom(
    TickerProvider vsync,
    this.viewer, {
    required this.reduced,
    required this.outsideBuild,
  }) {
    _ticker = vsync.createTicker((elapsed) {
      final u = math.min(1.0, elapsed.inMicroseconds / 1000 / _ms);
      if (u == 1) {
        _ticker.stop();
        _place(_goal);
        return _rest();
      }
      final k = 1 - math.pow(1 - u, 4).toDouble();
      _place((
        _from.$1 + (_goal.$1 - _from.$1) * k,
        Offset.lerp(_from.$2, _goal.$2, k)!,
      ));
    });
  }

  final Viewer viewer;
  final bool Function() reduced;

  /// Runs now, or after the frame if the widgets are being built.
  final void Function(VoidCallback) outsideBuild;

  /// The scale it goes to, for the buttons.
  final aimed = ValueNotifier(1.0);

  /// The page that needs its sharpest image.
  final sharp = ValueNotifier<int?>(null);

  /// Where the fingers on the stage are, except those that something else took.
  final fingers = <int, Offset>{};

  /// The finger that turns the page.
  int? turning;

  _View _view = _normal;

  /// Where the book is going, or where it rests. A glide follows it if it
  /// changes on the way. In the hand, only its scale counts.
  _View _goal = _normal;
  _View _from = _normal;
  int _ms = 0;
  late final Ticker _ticker;
  Timer? _timer;

  Size _stage = Size.zero;
  Object? _room;
  Turn? _turn;

  /// Page in the middle, and the point of it that is there, in heights of the
  /// book.
  int _page = 0;
  Offset _spot = Offset.zero;

  double get scale => _view.$1;
  Offset get offset => _view.$2;
  bool get enlarged => scale != 1;
  bool get canZoomIn => aimed.value < _max;
  bool get canZoomOut => aimed.value > 1;
  Offset get _middle => _stage.center(Offset.zero);
  bool get _returning => _ticker.isActive && _goal == _normal;

  /// Enlarged or about to be, and not on its way back: what moves the book must
  /// not stop it.
  bool get movable => _goal.$1 != 1;

  /// The next finger can turn the page.
  bool get canTurn => fingers.isEmpty && !movable;

  Matrix4 get matrix =>
      Matrix4.diagonal3Values(scale, scale, 1)
        ..setTranslationRaw(offset.dx, offset.dy, 0);

  // From where the book is going, so that two quick presses count as two.
  void zoomIn() => to(_goal.$1 < _double ? _double : _max);
  void zoomOut() => to(_goal.$1 > _double ? _double : 1);
  void toggle(Offset at) => to(movable ? 1 : _double, at);
  void by(double factor, [Offset? at]) => to(_goal.$1 * factor, at);

  /// Glides to a scale around a point of the stage. Default: its middle.
  void to(double scale, [Offset? at]) {
    final from = at == null && !_held ? _goal : _view;
    // A finger that had the book does not take it back.
    _held = false;
    _glide(_around(at ?? _middle, scale.clamp(1.0, _max), from));
  }

  /// Moves by a part of the stage.
  void move(double dx, double dy) =>
      _shove(Offset(dx * _stage.width, dy * _stage.height));

  /// Brings a point of the stage to the middle.
  void center(Offset point) {
    final (s, at) = _around(point, _goal.$1);
    _glide((s, at + _middle - point));
  }

  void _shove(Offset by) {
    final (s, at) = _held ? _around(_middle, _goal.$1) : _goal;
    _glide((s, at + by));
  }

  // Wheels already go little by little: they move at once, or change where a
  // glide goes.

  void scroll(Offset delta) {
    if (movable) _jump((_goal.$1, _goal.$2 - delta));
  }

  void scaleAt(Offset at, double factor) =>
      _jump(_around(at, (_goal.$1 * factor).clamp(1.0, _max)));

  // Fingers and trackpads.

  bool _held = false;

  /// The fingers have moved it since they took it.
  bool _dragged = false;
  Offset _grip = Offset.zero;
  double _gripScale = 1;

  /// How far beyond the edges a pinch had left the book.
  Offset _over = Offset.zero;

  /// The book is in the hand.
  bool get held => _held;

  /// Takes the book by a point of the stage.
  void grab(Offset at) {
    _stop();
    _held = true;
    _dragged = false;
    _grip = (at - offset) / scale;
    _gripScale = scale;
    _over = offset - _bound(_view).$2;
  }

  /// Takes the point that was grabbed to another place. [loose] goes a little
  /// beyond the limits, until the fingers leave. Otherwise it goes no further
  /// than where it was grabbed.
  void drag(Offset at, {double factor = 1, bool loose = false}) {
    if (!_held) return;
    final s = loose
        ? (_gripScale * factor).clamp(0.8, _max * 1.2)
        : (_gripScale * factor).clamp(1.0, math.max<double>(_max, _gripScale));
    final to = at - _grip * s;
    final before = scale;
    _dragged = true;
    _place((s, loose ? to : _bound((s, to - _over)).$2 + _over));
    // One finger never changes the scale: if it stopped the book on its way to
    // one, that one still comes.
    if (scale != before) _goal = _view;
  }

  void release([Offset velocity = Offset.zero]) {
    if (!_held) return;
    _held = false;
    final aim = _goal.$1;
    if (!_dragged && aim != scale) return _glide(_goal);
    final more = reduced() ? Offset.zero : velocity * _fling;
    final (s, at) = _around(_middle, aim < 1.05 ? 1 : math.min(aim, _max));
    _glide((s, at + more), more == Offset.zero ? 260 : 420);
  }

  /// A finger that comes down while the book goes back to normal size finds it
  /// there. Returns the event as the book sees it now.
  PointerDownEvent arrive(PointerDownEvent event) {
    if (!enlarged || !_returning) return event;
    // Where the book is in the stage at normal size.
    final book = Offset(
      (_stage.width - viewer.bookWidth) / 2,
      (_stage.height - viewer.h) / 2,
    );
    final moved = matrix
      ..multiply(Matrix4.translationValues(book.dx, book.dy, 0))
      ..multiply(event.transform ?? Matrix4.identity());
    reset();
    return event.transformed(
      Matrix4.translationValues(-book.dx, -book.dy, 0)..multiply(moved),
    );
  }

  /// Normal size, at once.
  void reset() {
    _stop();
    _held = false;
    _place(_goal = _normal);
    _rest();
  }

  /// Follows the viewer. Runs in every build, that is, when the pages change
  /// place or the size changes.
  void layout(Size stage) {
    final landed = _turn != null && viewer.turn == null;
    final started = viewer.turn != null && !identical(viewer.turn, _turn);
    _turn = viewer.turn;
    final room = (stage, viewer.w, viewer.h, viewer.pair);
    final resized = room != _room;
    _room = room;
    _stage = stage;
    if (started && (enlarged || _goal != _normal)) to(1);
    if (_turn != null || _held) return;
    var next = _goal;
    // A turn already sent it back to 1. If it is larger, it was enlarged in
    // the meantime.
    if (!landed && !viewer.visiblePages.contains(_page)) {
      next = _normal;
    } else if (resized && !landed) {
      final s = next.$1;
      next = (s, _middle - (_area(_page).topLeft + _spot * viewer.h) * s);
    }
    next = _bound(next);
    // If it is on its way to a good place, it goes on.
    if (next != _goal) {
      _stop();
      _place(_goal = next);
    }
    if (!_ticker.isActive) _rest();
  }

  /// The page to keep when only one fits.
  int? get keep =>
      enlarged && viewer.visiblePages.contains(_page) ? _page : null;

  /// Place of a page in the stage at normal size.
  Rect _area(int page) => Rect.fromLTWH(
    (_stage.width - viewer.bookWidth) / 2 +
        viewer.restShift +
        (viewer.pair && viewer.isRight(page) ? viewer.w : 0),
    (_stage.height - viewer.h) / 2,
    viewer.w,
    viewer.h,
  );

  /// The pages fill the stage, or stay centered in it.
  _View _bound(_View view) {
    final (s, at) = view;
    final pages = viewer.visiblePages.map(_area);
    if (s == 1 || pages.isEmpty) return _normal;
    final all = pages.reduce((a, b) => a.expandToInclude(b));
    double axis(double room, double from, double to, double t) =>
        (to - from) * s <= room
        ? (room - (from + to) * s) / 2
        : t.clamp(room - to * s, -from * s);
    return (
      s,
      Offset(
        axis(_stage.width, all.left, all.right, at.dx),
        axis(_stage.height, all.top, all.bottom, at.dy),
      ),
    );
  }

  /// Another scale, with what is under a point where it is.
  _View _around(Offset at, double scale, [_View? from]) {
    final (s, offset) = from ?? _view;
    return (scale, at - (at - offset) / s * scale);
  }

  void _place(_View view) {
    // A sheet may be in the hand.
    if (!enlarged && view.$1 != 1) viewer.cancel();
    _view = view.$1 == 1 ? _normal : view;
    notifyListeners();
  }

  void _glide(_View to, [int ms = 260]) {
    _stop();
    _goal = _bound(to);
    _tell();
    if (reduced() ||
        ((_goal.$1 - scale).abs() < 0.001 &&
            (_goal.$2 - offset).distance < 0.01)) {
      _place(_goal);
      return _rest();
    }
    _from = _view;
    _ms = ms;
    _ticker.start();
  }

  void _jump(_View to) {
    _goal = _bound(to);
    _tell();
    if (_ticker.isActive) return;
    _stop();
    _place(_goal);
    _timer = Timer(const Duration(milliseconds: 150), _rest);
  }

  void _tell() => outsideBuild(() => aimed.value = _goal.$1);

  void _stop() {
    _ticker.stop();
    _timer?.cancel();
  }

  void _rest() {
    final pages = viewer.visiblePages;
    if (pages.isEmpty) return;
    final at = (_middle - offset) / scale;
    double far(int page) => (_area(page).center.dx - at.dx).abs();
    _page = pages.reduce((a, b) => far(b) < far(a) ? b : a);
    _spot = (at - _area(_page).topLeft) / math.max(1, viewer.h);
    outsideBuild(() {
      aimed.value = scale;
      sharp.value = scale > _sharp && viewer.turn == null ? _page : null;
    });
  }

  @override
  void dispose() {
    _timer?.cancel();
    _ticker.dispose();
    aimed.dispose();
    sharp.dispose();
    super.dispose();
  }
}

/// Pinch, double tap and trackpad, and one finger while the book is enlarged.
/// At normal size it leaves one finger to the others.
class ZoomGesture extends OneSequenceGestureRecognizer {
  ZoomGesture(this.zoom);

  final Zoom zoom;
  bool doubleTap = true;

  final _won = <int>{};

  /// How far apart the fingers were when the pinch began.
  double? _apart;

  /// The finger moved enough not to be a tap.
  bool _moved = false;
  VelocityTracker? _speed;
  PointerDownEvent? _press;
  ({Offset at, Duration time})? _tap;

  /// The second tap, until it is known that no button wanted it.
  ({int pointer, Offset at})? _second;

  /// Where the fingers of a trackpad came down.
  Offset _pad = Offset.zero;
  bool _padHeld = false;

  Map<int, Offset> get _fingers => zoom.fingers;

  @override
  String get debugDescription => 'zoom';

  @override
  bool isPointerAllowed(PointerDownEvent event) =>
      (event.kind != PointerDeviceKind.mouse ||
          event.buttons == kPrimaryButton) &&
      super.isPointerAllowed(event);

  @override
  void addAllowedPointer(PointerDownEvent event) {
    super.addAllowedPointer(event);
    _fingers[event.pointer] = event.localPosition;
    if (_fingers.length == 1) {
      zoom.arrive(event);
      _press = event;
      if (zoom.movable) _hold(event.localPosition, event.kind);
      return;
    }
    _press = null;
    zoom.viewer.cancel();
    for (final pointer in [..._fingers.keys]) {
      resolvePointer(pointer, GestureDisposition.accepted);
    }
    if (_fingers.length == 2) _pinch();
  }

  /// The middle of the first two fingers, and how far apart they are.
  (Offset, double) get _pair {
    final [a, b, ...] = [..._fingers.values];
    return ((a + b) / 2, math.max(1, (a - b).distance));
  }

  void _pinch() {
    final (middle, apart) = _pair;
    _apart = apart;
    zoom.grab(middle);
  }

  void _hold(Offset at, PointerDeviceKind kind) {
    _moved = false;
    _speed = VelocityTracker.withKind(kind);
    zoom.grab(at);
  }

  @override
  void handleEvent(PointerEvent event) {
    switch (event) {
      case PointerMoveEvent():
        _move(event);
      case PointerUpEvent():
        _up(event);
      case PointerPanZoomUpdateEvent():
        _padMoved(event);
      case PointerPanZoomEndEvent():
        if (_padHeld) zoom.release(_velocity);
        _padHeld = false;
        _forget(event.pointer);
      case PointerCancelEvent():
        _lift(event);
        _forget(event.pointer);
    }
  }

  void _move(PointerMoveEvent event) {
    if (!_fingers.containsKey(event.pointer)) return;
    final at = _fingers[event.pointer] = event.localPosition;
    final slop = event.kind == PointerDeviceKind.mouse
        ? 3
        : gestureSettings?.touchSlop ?? kTouchSlop;
    if (_press case final press?
        when (event.position - press.position).distance > slop) {
      _press = null;
      if (zoom.held) {
        // Buttons and lists compete until here.
        resolvePointer(event.pointer, GestureDisposition.accepted);
        zoom.grab(at);
        _moved = true;
      }
    }
    if (_apart case final apart?) {
      final (middle, now) = _pair;
      zoom.drag(middle, factor: now / apart, loose: true);
    } else if (_moved) {
      _speed?.addPosition(event.timeStamp, at);
      zoom.drag(at);
    }
  }

  Offset get _velocity => _speed?.getVelocity().pixelsPerSecond ?? Offset.zero;

  void _up(PointerUpEvent event) {
    final pointer = event.pointer;
    final press = _press;
    final last = _tap;
    _tap = null;
    _lift(event, _moved ? _velocity : Offset.zero);
    if (!doubleTap ||
        press == null ||
        event.timeStamp - press.timeStamp > const Duration(milliseconds: 300)) {
      return _forget(pointer);
    }
    final at = event.localPosition;
    if (last == null ||
        event.timeStamp - last.time > const Duration(milliseconds: 350) ||
        (at - last.at).distance > 40) {
      _tap = (at: at, time: event.timeStamp);
      return _forget(pointer);
    }
    if (_won.contains(pointer)) {
      zoom.toggle(at);
      return _forget(pointer);
    }
    _second = (pointer: pointer, at: at);
    stopTrackingPointer(pointer);
  }

  /// A finger that is no longer here. The book stays with the others.
  void _lift(PointerEvent event, [Offset velocity = Offset.zero]) {
    if (_fingers.remove(event.pointer) == null) return;
    _press = null;
    final pinched = _apart != null;
    _apart = null;
    if (zoom.held) {
      if (_fingers.length > 1) return _pinch();
      if (_fingers.isEmpty) {
        zoom.release(velocity);
      } else if (pinched && zoom.scale > 1) {
        _hold(_fingers.values.single, event.kind);
        _moved = true;
      }
    }
    if (_fingers.isEmpty) _moved = false;
  }

  void _forget(int pointer) {
    resolvePointer(pointer, GestureDisposition.rejected);
    stopTrackingPointer(pointer);
    _won.remove(pointer);
  }

  @override
  void acceptGesture(int pointer) {
    if (_second case final second? when second.pointer == pointer) {
      _second = null;
      resolvePointer(pointer, GestureDisposition.accepted);
      return zoom.toggle(second.at);
    }
    _won.add(pointer);
  }

  @override
  void rejectGesture(int pointer) {
    if (_second?.pointer == pointer) _second = null;
    // The one that turns the page is still ours, for a pinch. The winner is
    // told after the others, so this has to wait for it.
    scheduleMicrotask(() {
      if (pointer == zoom.turning || !_fingers.containsKey(pointer)) return;
      _lift(PointerCancelEvent(pointer: pointer));
      _forget(pointer);
    });
  }

  // Two fingers on a trackpad.

  @override
  void addAllowedPointerPanZoom(PointerPanZoomStartEvent event) {
    super.addAllowedPointerPanZoom(event);
    startTrackingPointer(event.pointer, event.transform);
    _pad = event.localPosition;
    _speed = VelocityTracker.withKind(event.kind);
  }

  void _padMoved(PointerPanZoomUpdateEvent event) {
    if (!_padHeld) {
      final moves = zoom.movable && event.localPan.distance > 1;
      if (!moves && (event.scale - 1).abs() < 0.03) return;
      resolvePointer(event.pointer, GestureDisposition.accepted);
      if (!_won.contains(event.pointer) || _fingers.isNotEmpty) return;
      _padHeld = true;
      zoom.grab(_pad);
    }
    _speed?.addPosition(event.timeStamp, event.localPan);
    zoom.drag(_pad + event.localPan, factor: event.scale);
  }

  @override
  void didStopTrackingLastPointer(int pointer) {}

  @override
  void dispose() {
    _fingers.clear();
    super.dispose();
  }
}
