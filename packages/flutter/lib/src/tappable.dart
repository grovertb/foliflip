import 'package:flutter/semantics.dart';
import 'package:flutter/widgets.dart';

/// A button for the finger, the mouse, the keyboard and the screen reader.
class Tappable extends StatefulWidget {
  const Tappable({
    super.key,
    required this.label,
    required this.onTap,
    this.enabled = true,
    this.link = false,
    this.radius = 4,
    this.sortKey,
    this.child = const SizedBox.expand(),
  });

  final String label;
  final VoidCallback onTap;

  /// When false it only looks disabled: it keeps the focus, or the arrow keys
  /// would stop working on the last page.
  final bool enabled;
  final bool link;
  final double radius;

  /// Place among what a screen reader finds around it.
  final SemanticsSortKey? sortKey;
  final Widget child;

  @override
  State<Tappable> createState() => _TappableState();
}

class _TappableState extends State<Tappable> {
  bool _focused = false, _hovered = false;

  late final _actions = <Type, Action<Intent>>{
    ActivateIntent: CallbackAction<ActivateIntent>(onInvoke: (_) => _tap()),
    ButtonActivateIntent: CallbackAction<ButtonActivateIntent>(
      onInvoke: (_) => _tap(),
    ),
  };

  void _tap() {
    if (widget.enabled) widget.onTap();
  }

  @override
  Widget build(BuildContext context) => Semantics(
    container: true,
    sortKey: widget.sortKey,
    button: !widget.link,
    link: widget.link,
    enabled: widget.enabled,
    label: widget.label,
    onTap: widget.enabled ? _tap : null,
    child: FocusableActionDetector(
      actions: _actions,
      mouseCursor: widget.enabled
          ? SystemMouseCursors.click
          : MouseCursor.defer,
      onShowFocusHighlight: (on) => setState(() => _focused = on),
      onShowHoverHighlight: (on) => setState(() => _hovered = on),
      child: GestureDetector(
        behavior: HitTestBehavior.opaque,
        excludeFromSemantics: true,
        onTap: _tap,
        child: DecoratedBox(
          decoration: BoxDecoration(
            color: _hovered && widget.enabled ? const Color(0x33888888) : null,
            borderRadius: BorderRadius.circular(widget.radius),
          ),
          child: FocusRing(
            shown: _focused,
            radius: widget.radius,
            child: widget.child,
          ),
        ),
      ),
    ),
  );
}

/// Two colours, so it is seen on any page.
class FocusRing extends StatelessWidget {
  const FocusRing({
    super.key,
    required this.shown,
    required this.child,
    this.radius = 0,
  });

  final bool shown;
  final double radius;
  final Widget child;

  @override
  Widget build(BuildContext context) => CustomPaint(
    foregroundPainter: shown ? _Ring(radius) : null,
    child: child,
  );
}

class _Ring extends CustomPainter {
  const _Ring(this.radius);
  final double radius;

  @override
  void paint(Canvas canvas, Size size) {
    final box = RRect.fromRectAndRadius(
      Offset.zero & size,
      Radius.circular(radius),
    );
    final line = Paint()..style = PaintingStyle.stroke;
    canvas
      ..drawRRect(
        box.deflate(4),
        line
          ..strokeWidth = 2
          ..color = const Color(0xFFFFFFFF),
      )
      ..drawRRect(
        box.deflate(1.5),
        line
          ..strokeWidth = 3
          ..color = const Color(0xFF007755),
      );
  }

  @override
  bool hitTest(Offset position) => false;

  @override
  bool shouldRepaint(_Ring oldDelegate) => radius != oldDelegate.radius;
}
