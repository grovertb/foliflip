import 'package:flutter/gestures.dart';

import 'viewer.dart';
import 'zoom.dart';

/// Gives the finger to the viewer. A second finger gives the sheet back.
class PageDrag extends PanGestureRecognizer {
  PageDrag(this.viewer, this.zoom)
    // Not the trackpad: it scrolls what is around the book.
    : super(
        supportedDevices: const {
          PointerDeviceKind.touch,
          PointerDeviceKind.mouse,
          PointerDeviceKind.stylus,
          PointerDeviceKind.invertedStylus,
          PointerDeviceKind.unknown,
        },
      ) {
    // Otherwise it starts on touch, before knowing which way the finger goes.
    onlyAcceptDragOnThreshold = true;
    onDown = (d) => viewer.down(d.localPosition);
    onStart = (d) => viewer.move(d.localPosition);
    onUpdate = (d) => viewer.move(d.localPosition);
    onEnd = (d) => viewer.end(d.velocity.pixelsPerSecond);
    onCancel = viewer.cancel;
  }

  final Viewer viewer;
  final Zoom zoom;
  int? _first;
  Offset _at = Offset.zero;

  /// A finger starts at 18 px, or 36 would pass before the sheet reacts. A
  /// sheet caught in the air answers sooner. With the mouse, up or down takes
  /// more, to keep the click of a button in the corner.
  @override
  bool hasSufficientGlobalDistanceToAccept(
    PointerDeviceKind pointerDeviceKind,
    double? deviceTouchSlop,
  ) {
    final slop = pointerDeviceKind == PointerDeviceKind.mouse
        ? (viewer.lifts(_at) ? 10 : 3)
        : viewer.held
        ? 8
        : kTouchSlop;
    return globalDistanceMoved.abs() > slop && viewer.wants(_at);
  }

  /// Enlarged, the finger moves the book.
  @override
  bool isPointerAllowed(PointerEvent event) =>
      (_first != null || zoom.canTurn) && super.isPointerAllowed(event);

  @override
  void acceptGesture(int pointer) {
    zoom.turning = pointer;
    super.acceptGesture(pointer);
  }

  @override
  void addAllowedPointer(PointerDownEvent event) {
    if (_first case final first?) {
      viewer.cancel();
      return rejectGesture(first);
    }
    _first = event.pointer;
    super.addAllowedPointer(zoom.arrive(event));
  }

  @override
  void didStopTrackingLastPointer(int pointer) {
    _first = null;
    super.didStopTrackingLastPointer(pointer);
  }

  @override
  void handleEvent(PointerEvent event) {
    // Once the drag has started, Flutter reports this as a normal end.
    if (event is PointerCancelEvent) viewer.cancel();
    if (event is PointerMoveEvent) {
      _at = event.localPosition;
      viewer.track(_at);
    }
    super.handleEvent(event);
  }
}
