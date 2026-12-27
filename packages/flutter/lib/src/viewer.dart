import 'dart:math' as math;

import 'package:flutter/scheduler.dart';
import 'package:flutter/widgets.dart';

import 'fold.dart';
import 'options.dart';

// Same values as the web viewer.
const _omega = 12.0; // critically damped spring
const _follow = 0.039; // seconds the paper takes to catch up with the finger
const _turnTime = 0.8; // seconds of an automatic turn
const _flick = 0.15; // seconds of velocity added to the finger when it lets go

/// The sheet in the air. Its coordinates start at the top of the spine.
class Turn {
  Turn({
    required this.to,
    required this.page,
    required this.dir,
    required this.gy,
    required this.start,
    required this.front,
    required this.commit,
    this.back,
    this.under,
    this.still,
  }) : x = start,
       y = gy;

  /// Spread and page it leads to.
  final int to, page;
  final int dir;

  /// Height where the sheet is grabbed.
  final double gy;

  /// Where it lies before turning. It ends on the opposite side.
  final double start;
  final int front;
  final int? back, under, still;

  /// Where it lands if nothing else happens.
  bool commit;
  double x, y;

  /// On its way and past the middle: a new gesture is for the next sheet.
  bool get leaves => commit && x * start < 0;
}

/// Which pages are open and where the sheet is. Listeners run on every frame
/// of a turn; [onArrange] only when pages change place, which is the only time
/// the widgets are rebuilt.
class Viewer extends ChangeNotifier {
  Viewer(
    TickerProvider vsync, {
    required int initialPageIndex,
    required this.count,
    required this.rtl,
    required this.cover,
    required this.reduced,
    required this.onArrange,
    required this.onFade,
    required this.onPageChange,
    required this.onTurnStart,
    required this.onTurnEnd,
  }) {
    index = pos = _clamp(initialPageIndex);
    _reported = '$index,';
    _ticker = vsync.createTicker((elapsed) {
      if (_step(elapsed.inMicroseconds / 1e6)) return _settle();
      _update();
    });
  }

  final bool Function() reduced;
  final VoidCallback onArrange;

  /// Replaces the fold when motion is reduced.
  final VoidCallback onFade;
  final void Function(PageChange) onPageChange;
  final void Function(TurnStart) onTurnStart;
  final void Function(TurnEnd) onTurnEnd;

  // Set through change().
  int count;
  bool rtl, cover;

  double w = 0, h = 0;

  /// Two pages at once.
  bool pair = false;
  late int index;

  /// Spread when in pairs, page when single.
  late int pos;
  Turn? turn;
  Fold? sheet;

  /// Centers a lone cover.
  double shift = 0;
  double _restShift = 0;

  /// The one of the open pages, also while a sheet moves.
  double get restShift => _restShift;

  late final Ticker _ticker;
  bool Function(double seconds) _step = (_) => true;
  late String _reported;
  bool _landing = false;
  VoidCallback? _queued;

  int get side => rtl ? -1 : 1;
  int get _lead => cover ? 1 : 0;
  double get spine => pair || rtl ? w : 0;
  double get bookWidth => pair ? 2 * w : w;
  int get _last => pair ? (count - 1 + _lead) ~/ 2 : count - 1;
  int _spreadOf(int i) => pair ? (i + _lead) ~/ 2 : i;
  int? _valid(int i) => i >= 0 && i < count ? i : null;
  int? _first(int k) => _valid(pair ? 2 * k - _lead : k);
  int? _second(int k) => pair ? _valid(2 * k - _lead + 1) : null;
  List<int> pagesOf(int k) => [?_first(k), ?_second(k)];
  List<int> get visiblePages => pagesOf(pos);
  bool canGo(int step) => count > 0 && pos + step >= 0 && pos + step <= _last;

  /// Without pages yet, the one asked for waits for them.
  int _clamp(int i) => math.max(0, count == 0 ? i : math.min(count - 1, i));

  /// The page lies on the right of the spine.
  bool isRight(int i) => pair ? ((i + _lead).isOdd) != rtl : !rtl;

  double _shiftOf(int k) {
    if (!pair || count == 0) return 0;
    final alone = _first(k) == null
        ? -side
        : _second(k) == null
        ? side
        : 0;
    return (alone * w / 2).roundToDouble();
  }

  /// Pages that must exist, in reading order: six at most.
  List<int> get mounted {
    final g = turn;
    return {
      if (g != null) ...[g.front, ?g.back, ?g.under, ?g.still],
      // A long jump only needs its own pages; the neighbours come when it lands.
      if (g == null || (g.to - pos).abs() == 1)
        for (var k = pos - 1; k <= pos + 1; k++) ...pagesOf(k),
    }.toList()..sort();
  }

  /// Alone, the sheet leaves past the spine: it fades instead of waiting there
  /// until it lands.
  double get fade => pair ? 1 : ((1 - (sheet?.t ?? 0)) / 0.3).clamp(0.0, 1.0);

  /// Changes what decides the place of the pages, and keeps the open one.
  void change(VoidCallback apply) {
    _land();
    apply();
    index = _clamp(index);
    pos = _spreadOf(index);
    shift = _restShift = _shiftOf(pos);
    _report();
    _resume();
  }

  void resize(double width, double height, {required bool pair}) {
    if (width == w && height == h && pair == this.pair) return;
    change(() {
      w = width;
      h = height;
      this.pair = pair;
    });
  }

  void goTo(int target, {bool animate = true}) {
    if (count == 0) {
      index = pos = _clamp(target);
      return;
    }
    if (_landing) {
      _queued = () => goTo(target, animate: animate);
      return;
    }
    _land();
    _queued = null;
    final page = _clamp(target);
    final to = _spreadOf(page);
    if (to == pos || w == 0 || !animate) {
      index = page;
      if (to != pos) {
        pos = to;
        shift = _restShift = _shiftOf(pos);
        onArrange();
      }
      return _report();
    }
    final g = _begin(to, h, page: page, commit: true);
    // The app may have gone somewhere else from onTurnStart.
    if (!identical(turn, g)) return;
    if (reduced()) {
      _settle();
      return onFade();
    }
    _run((s) {
      final u = math.min(1.0, s / _turnTime);
      final ease = u < 0.5
          ? 4 * u * u * u
          : 1 - math.pow(-2 * u + 2, 3).toDouble() / 2;
      g.x = g.start * math.cos(math.pi * ease);
      g.y = h - math.sin(math.pi * ease) * h * 0.16;
      return u >= 1;
    });
  }

  void advance(int step, {bool animate = true}) {
    if (_landing) {
      _queued = () => advance(step, animate: animate);
      return;
    }
    _land();
    if (!canGo(step)) return _resume();
    goTo(pagesOf(pos + step).first, animate: animate);
  }

  // Gestures. Points are relative to the book when it is not shifted.

  bool _dragging = false, _caught = false;

  /// The finger that is down may still start a turn.
  bool _open = false;
  bool get held => _dragging;

  /// 1 for a right corner, -1 for a left one, 0 anywhere else.
  int _corner = 0;

  /// How far the paper goes for each pixel of the finger.
  double _gain = 1;
  Offset _down = Offset.zero, _finger = Offset.zero, _grip = Offset.zero;

  /// Where the finger puts the paper.
  double get _paperX =>
      _finger.dx + (_gain - 1) * (_finger.dx - _down.dx) - shift - spine;

  int _cornerAt(Offset p) {
    final grip = math.min(88.0, w * 0.3);
    if (p.dy >= grip && p.dy <= h - grip) return 0;
    final x = p.dx - shift;
    final c = x > bookWidth - grip
        ? 1
        : x < grip
        ? -1
        : 0;
    // Alone, a page has no corners to lift next to the spine.
    if (!pair && c != side) return 0;
    // With a sheet in the air, the open page is still the one before it.
    return canGo(c * side) || (!pair && turn != null) ? c : 0;
  }

  static bool _steep(Offset d) => d.dx.abs() < d.dy.abs() * 0.6;

  /// Sideways the page turns. Up or down, only a corner lifts.
  bool _turns(Offset d) => !_steep(d) || _corner != 0;

  /// The movement up to [p] would lift a corner.
  bool lifts(Offset p) => !_dragging && _steep(p - _down);

  /// The movement up to [p] is for the book, not for something that scrolls.
  bool wants(Offset p) => _dragging || _turns(p - _down);

  /// The sheet moves with the finger from where it is, without a jump.
  void _hold(Turn g) {
    // Alone, the edge of the page that returns advances as much as the finger,
    // and the corner twice as much.
    _gain = !pair && g.start * g.dir < 0 ? 2 : 1;
    _grip = Offset(g.x - _paperX, g.y - _finger.dy);
    _followFinger(g);
  }

  void down(Offset p) {
    _caught = false;
    _open = count > 0 && w > 0;
    if (!_open) return;
    _down = _finger = p;
    _gain = 1;
    _corner = _cornerAt(p);
    if (turn case final g? when !g.leaves) {
      _caught = true;
      _hold(g);
    }
  }

  /// The finger moved enough to mean something. Runs again until it decides.
  void move(Offset p) {
    _finger = p;
    if (_dragging || !_open) return;
    final d = p - _down;
    if (!_turns(d)) return;
    _open = false;
    // Sideways, a single page goes where the finger goes, also from a corner.
    final steep = _steep(d);
    final way = (pair || steep) && _corner != 0
        ? _corner
        : d.dx < 0
        ? 1
        : -1;
    final step = way * side;
    final from = pos;
    Offset? was;
    if (turn case final g?) {
      if (!g.leaves) {
        _caught = true;
        return _hold(g);
      }
      was = Offset(g.x, g.y - g.gy);
      _land();
    }
    // With no sheet to turn, what the app asked for meanwhile goes on.
    if (!canGo(step)) return _resume();
    _queued = null;
    final g = _begin(
      pos + step,
      _down.dy < h * 0.3
          ? 0
          : _down.dy > h * 0.7
          ? h
          : _down.dy,
    );
    if (!identical(turn, g)) return;
    // The same sheet comes back from where it was, with its tilt.
    if (was != null && g.to == from) {
      g.x = was.dx;
      g.y = g.gy + was.dy;
    }
    if (!pair && g.start * g.dir < 0) return _hold(g);
    _grip = Offset.zero;
    _followFinger(g);
  }

  /// A sheet already held follows from the first pixel.
  void track(Offset p) {
    if (_dragging) _finger = p;
  }

  void end(Offset velocity) {
    final g = turn;
    if (!_dragging || g == null) return;
    final to = -g.start.sign;
    // The finger decides, not the paper, which lags behind when the phone is
    // busy. Alone, the page turns by how far it goes, wherever it starts.
    final travel = (_finger.dx - _down.dx + _flick * velocity.dx) * to;
    final v = Offset(velocity.dx * _gain, velocity.dy);
    var commit = _caught || travel >= w * (pair ? 0.15 : 0.3);
    if (_caught || pair) {
      // Measured with the book where it is when the sheet stands on the spine.
      final middle = (_restShift + _shiftOf(g.to)) / 2;
      final reach = _paperX + _grip.dx + shift - middle + _flick * v.dx;
      commit = commit && reach * to > (pair ? 0 : w * -0.35);
    }
    _release(g, v, commit);
  }

  /// The finger left without dragging, or the system took the gesture away.
  /// A sheet caught on its way to another page still gets there.
  void cancel() {
    _open = false;
    if (turn case final g? when _dragging) _release(g, Offset.zero, g.commit);
  }

  /// Prepares a sheet. [page] is the index to report when it lands.
  Turn _begin(int to, double gy, {int? page, bool commit = false}) {
    final forward = to > pos;
    final from = visiblePages.first;
    page ??= pagesOf(to).first;
    final Turn g;
    if (pair) {
      final dir = forward ? side : -side;
      g = Turn(
        to: to,
        page: page,
        dir: dir,
        gy: gy,
        start: dir * w,
        commit: commit,
        front: (forward ? _second(pos) : _first(pos))!,
        back: forward ? _first(to) : _second(to),
        under: forward ? _second(to) : _first(to),
        still: forward ? _first(pos) : _second(pos),
      );
    } else {
      g = Turn(
        to: to,
        page: page,
        dir: side,
        gy: gy,
        start: forward ? side * w : -side * w,
        commit: commit,
        front: forward ? pos : to,
        under: forward ? to : pos,
      );
    }
    turn = g;
    sheet = fold(w, h, g.gy, g.x, g.y, g.dir);
    onArrange();
    onTurnStart(TurnStart(from: from, to: page));
    return g;
  }

  void _followFinger(Turn g) {
    _dragging = true;
    var previous = 0.0;
    // Smoothed by time, so it feels the same at 60 and 120 Hz.
    _run((s) {
      final k = 1 - math.exp((previous - s) / _follow);
      previous = s;
      g.x += (_paperX + _grip.dx - g.x) * k;
      g.y += (_finger.dy + _grip.dy - g.y) * k;
      return false;
    });
  }

  /// The sheet falls to one side with the velocity it had.
  void _release(Turn g, Offset v, bool commit) {
    _dragging = false;
    g.commit = commit;
    if (reduced()) {
      _settle();
      return onFade();
    }
    final x0 = g.x, y0 = g.y, goal = commit ? -g.start : g.start;
    var landed = false;
    _run((s) {
      // Stays down after the first contact, so a fast flick does not bounce.
      if (!landed) g.x = spring(x0, goal, v.dx, _omega, 1, s).$1;
      landed = landed || (s > 0 && (goal - g.x) * (goal - x0).sign < 0.5);
      if (landed) g.x = goal;
      g.y = spring(y0, g.gy, v.dy, _omega, 1, s).$1;
      return s > 0.75 || (landed && (g.y - g.gy).abs() < 0.5);
    });
  }

  /// Calls [step] with the seconds elapsed until it returns true.
  void _run(bool Function(double) step) {
    _step = step;
    _ticker
      ..stop()
      ..start();
  }

  void _update() {
    final g = turn!;
    final f = sheet = fold(w, h, g.gy, g.x, g.y, g.dir);
    shift = _restShift + (_shiftOf(g.to) - _restShift) * f.t;
    notifyListeners();
  }

  /// Lands the sheet at once, wherever it was going.
  void _settle() {
    _ticker.stop();
    // The finger that had it does not take the next one.
    if (_dragging) _open = false;
    _dragging = false;
    final g = turn;
    if (g == null) return;
    turn = null;
    sheet = null;
    if (g.commit) {
      pos = g.to;
      index = g.page;
    }
    shift = _restShift = _shiftOf(pos);
    onArrange();
    onTurnEnd(TurnEnd(pageIndex: index, completed: g.commit));
    _report();
  }

  /// Lands the sheet because something newer is about to happen. A turn asked
  /// for by the app meanwhile waits for _resume, or gives way to the newer one.
  void _land() {
    _queued = null;
    _landing = true;
    try {
      _settle();
    } finally {
      _landing = false;
    }
  }

  void _resume() {
    final go = _queued;
    _queued = null;
    go?.call();
  }

  /// Tells the app when the page changes, but not about the first one.
  void _report() {
    final now = '$index,${visiblePages.join(',')}';
    if (now == _reported) return;
    final initial = _reported == '$index,';
    _reported = now;
    if (!initial) {
      onPageChange(PageChange(pageIndex: index, visiblePages: visiblePages));
    }
  }

  @override
  void dispose() {
    _ticker.dispose();
    super.dispose();
  }
}
